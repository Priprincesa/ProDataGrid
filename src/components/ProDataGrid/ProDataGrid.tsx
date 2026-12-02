import { useMemo, useState } from 'react';
import {
  DataGrid,
  type GridColDef,
  type GridRowClassNameParams,
  type GridSortModel,
  type GridValidRowModel,
} from '@mui/x-data-grid';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Popover from '@mui/material/Popover';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';

/* ------------------------------------------------------------------ */
/* Tipos                                                               */
/* ------------------------------------------------------------------ */

export type AggregationFn = 'sum' | 'avg' | 'min' | 'max' | 'count';
export type AggregationModel = Record<string, AggregationFn>;

const AGG_LABELS: Record<AggregationFn, string> = {
  sum: 'Soma',
  avg: 'Média',
  min: 'Mínimo',
  max: 'Máximo',
  count: 'Contagem',
};

const GROUP_FIELD = '__group__';

type RowKind = 'leaf' | 'group' | 'total';

interface ProDataGridProps {
  rows: GridValidRowModel[];
  columns: GridColDef[];
  /** Campos agrupados inicialmente (ordem = hierarquia). */
  defaultGroupBy?: string[];
  /** Agregações iniciais, ex.: { quantity: 'sum' } */
  defaultAggregation?: AggregationModel;
  /** Começar com os grupos expandidos. */
  defaultExpanded?: boolean;
  height?: number | string;
  loading?: boolean;
}

/* ------------------------------------------------------------------ */
/* Funções auxiliares                                                  */
/* ------------------------------------------------------------------ */

const compare = (a: unknown, b: unknown): number => {
  if (a == null) return b == null ? 0 : -1;
  if (b == null) return 1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b));
};

function aggregate(values: unknown[], fn: AggregationFn): number | null {
  if (fn === 'count') return values.filter((v) => v != null).length;
  const nums = values.filter((v): v is number => typeof v === 'number');
  if (nums.length === 0) return null;
  switch (fn) {
    case 'sum':
      return nums.reduce((acc, n) => acc + n, 0);
    case 'avg':
      return nums.reduce((acc, n) => acc + n, 0) / nums.length;
    case 'min':
      return Math.min(...nums);
    case 'max':
      return Math.max(...nums);
  }
}

function computeAggregates(
  leaves: GridValidRowModel[],
  model: AggregationModel,
): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  for (const [field, fn] of Object.entries(model)) {
    out[field] = aggregate(
      leaves.map((r) => r[field]),
      fn,
    );
  }
  return out;
}

/** Junta todas as linhas folha de um nível (usado para agregar grupos). */
function buildFlatRows(
  rows: GridValidRowModel[],
  groupBy: string[],
  aggModel: AggregationModel,
  expanded: Set<string>,
  depth = 0,
  parentKey = '',
): GridValidRowModel[] {
  if (depth >= groupBy.length) {
    return rows.map((r) => ({ ...r, __kind: 'leaf' as RowKind, __depth: depth }));
  }

  const field = groupBy[depth];
  const groups = new Map<unknown, GridValidRowModel[]>();
  for (const row of rows) {
    const key = row[field];
    const list = groups.get(key);
    if (list) list.push(row);
    else groups.set(key, [row]);
  }

  const orderedKeys = [...groups.keys()].sort(compare);
  const result: GridValidRowModel[] = [];

  for (const value of orderedKeys) {
    const children = groups.get(value)!;
    const id = `${parentKey}/${field}:${String(value)}`;

    result.push({
      id,
      __kind: 'group' as RowKind,
      __depth: depth,
      __label: value == null || value === '' ? '(vazio)' : String(value),
      __count: children.length,
      ...computeAggregates(children, aggModel),
    });

    if (expanded.has(id)) {
      result.push(...buildFlatRows(children, groupBy, aggModel, expanded, depth + 1, id));
    }
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* Componente                                                          */
/* ------------------------------------------------------------------ */

export default function ProDataGrid({
  rows,
  columns,
  defaultGroupBy = [],
  defaultAggregation = {},
  defaultExpanded = false,
  height = 520,
  loading,
}: ProDataGridProps) {
  const [groupBy, setGroupBy] = useState<string[]>(defaultGroupBy);
  const [aggModel, setAggModel] = useState<AggregationModel>(defaultAggregation);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [expandAll, setExpandAll] = useState(defaultExpanded);
  const [sortModel, setSortModel] = useState<GridSortModel>([]);
  const [search, setSearch] = useState('');
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  /* 1) busca -> 2) ordenação das folhas -> 3) agrupamento + agregação */
  const processedRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    let leaves = term
      ? rows.filter((r) =>
          columns.some((c) => String(r[c.field] ?? '').toLowerCase().includes(term)),
        )
      : rows;

    if (sortModel.length > 0) {
      const { field, sort } = sortModel[0];
      leaves = [...leaves].sort((a, b) => {
        const res = compare(a[field], b[field]);
        return sort === 'desc' ? -res : res;
      });
    }

    // "expandir tudo": gera o conjunto completo de ids de grupo
    let expandedSet = expanded;
    if (expandAll && groupBy.length > 0) {
      const all = new Set<string>();
      const walk = (rs: GridValidRowModel[], depth: number, parent: string) => {
        if (depth >= groupBy.length) return;
        const field = groupBy[depth];
        const map = new Map<unknown, GridValidRowModel[]>();
        rs.forEach((r) => {
          const l = map.get(r[field]);
          if (l) l.push(r);
          else map.set(r[field], [r]);
        });
        map.forEach((children, value) => {
          const id = `${parent}/${field}:${String(value)}`;
          if (!expanded.has(`!${id}`)) all.add(id);
          walk(children, depth + 1, id);
        });
      };
      walk(leaves, 0, '');
      expandedSet = all;
    }

    const flat = buildFlatRows(leaves, groupBy, aggModel, expandedSet);

    if (Object.keys(aggModel).length > 0) {
      flat.push({
        id: '__total__',
        __kind: 'total' as RowKind,
        __depth: 0,
        __label: 'Total',
        ...computeAggregates(leaves, aggModel),
      });
    }
    return flat;
  }, [rows, columns, search, sortModel, groupBy, aggModel, expanded, expandAll]);

  /* Colunas: coluna de grupo + colunas originais com título de agregação */
  const gridColumns = useMemo<GridColDef[]>(() => {
    const base = columns.map((col) => {
      const fn = aggModel[col.field];
      const isGrouped = groupBy.includes(col.field);
      return {
        ...col,
        sortable: false === col.sortable ? false : true,
        headerName: fn
          ? `${col.headerName ?? col.field} (${AGG_LABELS[fn].toLowerCase()})`
          : col.headerName,
        // grupos/total só preenchem campos agregados; o resto fica vazio
        _hiddenByGroup: isGrouped,
      } as GridColDef;
    });

    if (groupBy.length === 0) return base;

    const groupCol: GridColDef = {
      field: GROUP_FIELD,
      headerName: groupBy
        .map((f) => columns.find((c) => c.field === f)?.headerName ?? f)
        .join(' > '),
      width: 260,
      sortable: false,
      renderCell: (params) => {
        const row = params.row as GridValidRowModel;
        if (row.__kind === 'total') return <strong>{row.__label}</strong>;
        if (row.__kind === 'leaf') return null;
        const isOpen = expandAll ? !expanded.has(`!${row.id}`) : expanded.has(row.id);
        return (
          <Box sx={{ display: 'flex', alignItems: 'center', pl: row.__depth * 2 }}>
            <IconButton
              size="small"
              onClick={(e) => {
                e.stopPropagation();
                if (expandAll) {
                  // no modo "expandir tudo" guardamos os recolhidos com prefixo "!"
                  setExpanded((prev) => {
                    const next = new Set(prev);
                    const k = `!${row.id}`;
                    if (next.has(k)) next.delete(k);
                    else next.add(k);
                    return next;
                  });
                } else {
                  toggle(row.id);
                }
              }}
            >
              {isOpen ? <ExpandMoreIcon fontSize="small" /> : <ChevronRightIcon fontSize="small" />}
            </IconButton>
            <span>
              {row.__label} ({row.__count})
            </span>
          </Box>
        );
      },
    };

    return [groupCol, ...base];
  }, [columns, aggModel, groupBy, expanded, expandAll]);

  const columnVisibilityModel = useMemo(
    () => Object.fromEntries(groupBy.map((f) => [f, false])),
    [groupBy],
  );

  const aggregableColumns = columns.filter((c) => c.type === 'number');

  return (
    <Box sx={{ height, width: '100%', display: 'flex', flexDirection: 'column', gap: 1 }}>
      {/* Barra de ferramentas */}
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
        <TextField
          size="small"
          label="Buscar"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <TextField
          select
          size="small"
          label="Agrupar por"
          sx={{ minWidth: 220 }}
          value={groupBy}
          onChange={(e) => {
            const v = e.target.value as unknown as string[];
            setGroupBy(v);
            setExpanded(new Set());
          }}
          slotProps={{ select: { multiple: true } }}
        >
          {columns.map((c) => (
            <MenuItem key={c.field} value={c.field}>
              {c.headerName ?? c.field}
            </MenuItem>
          ))}
        </TextField>
        {groupBy.length > 0 && (
          <Button
            size="small"
            onClick={() => {
              setExpanded(new Set());
              setExpandAll((v) => !v);
            }}
          >
            {expandAll ? 'Recolher tudo' : 'Expandir tudo'}
          </Button>
        )}
        <Button size="small" onClick={(e) => setAnchor(e.currentTarget)}>
          Agregações
        </Button>
        <Popover open={!!anchor} anchorEl={anchor} onClose={() => setAnchor(null)}>
          <Stack spacing={2} sx={{ p: 2, minWidth: 260 }}>
            {aggregableColumns.length === 0 && <span>Nenhuma coluna numérica.</span>}
            {aggregableColumns.map((c) => (
              <TextField
                key={c.field}
                select
                size="small"
                label={c.headerName ?? c.field}
                value={aggModel[c.field] ?? ''}
                onChange={(e) => {
                  const value = e.target.value as AggregationFn | '';
                  setAggModel((prev) => {
                    const next = { ...prev };
                    if (value === '') delete next[c.field];
                    else next[c.field] = value;
                    return next;
                  });
                }}
              >
                <MenuItem value="">Nenhuma</MenuItem>
                {(Object.keys(AGG_LABELS) as AggregationFn[]).map((fn) => (
                  <MenuItem key={fn} value={fn}>
                    {AGG_LABELS[fn]}
                  </MenuItem>
                ))}
              </TextField>
            ))}
          </Stack>
        </Popover>
      </Stack>

      {/* Grid */}
      <Box sx={{ flex: 1, minHeight: 0 }}>
        <DataGrid
          rows={processedRows}
          columns={gridColumns}
          loading={loading}
          getRowId={(r) => r.id}
          columnVisibilityModel={columnVisibilityModel}
          sortingMode="server"
          sortModel={sortModel}
          onSortModelChange={setSortModel}
          disableColumnFilter
          disableRowSelectionOnClick
          hideFooterPagination={groupBy.length > 0 || Object.keys(aggModel).length > 0}
          getRowClassName={(p: GridRowClassNameParams) => `row-${p.row.__kind ?? 'leaf'}`}
          sx={{
            '& .row-group': { fontWeight: 600, bgcolor: 'action.hover' },
            '& .row-total': { fontWeight: 700, bgcolor: 'action.selected' },
          }}
        />
      </Box>
    </Box>
  );
}
