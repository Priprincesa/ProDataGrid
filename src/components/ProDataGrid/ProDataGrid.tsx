import { createContext, useContext, useMemo, useRef, useState } from 'react';
import {
  DataGrid,
  GridColumnMenuContainer,
  GridPreferencePanelsValue,
  useGridApiRef,
  type GridColDef,
  type GridColumnMenuProps,
  type GridColumnVisibilityModel,
  type GridRowClassNameParams,
  type GridSortModel,
  type GridValidRowModel,
} from '@mui/x-data-grid';
import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import MenuItem from '@mui/material/MenuItem';
import Popover from '@mui/material/Popover';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import CloseIcon from '@mui/icons-material/Close';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import FilterAltIcon from '@mui/icons-material/FilterAlt';
import FunctionsIcon from '@mui/icons-material/Functions';
import GroupWorkIcon from '@mui/icons-material/GroupWork';
import ViewColumnIcon from '@mui/icons-material/ViewColumn';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';

/* ================================================================== */
/* Tipos e constantes                                                  */
/* ================================================================== */

export type AggregationFn = 'sum' | 'avg' | 'min' | 'max' | 'count';
export type AggregationModel = Record<string, AggregationFn>;

const AGG_LABELS: Record<AggregationFn, string> = {
  sum: 'Soma',
  avg: 'Média',
  min: 'Mínimo',
  max: 'Máximo',
  count: 'Contagem',
};

export interface FilterItem {
  id: number;
  field: string;
  operator: string;
  value: string;
}
export interface FilterModel {
  logic: 'and' | 'or';
  items: FilterItem[];
}

type RowKind = 'leaf' | 'group' | 'total';
const GROUP_FIELD = '__group__';

/* ---------------- Operadores de filtro por tipo de coluna ---------------- */

type Op = [value: string, label: string];

const OPS_STRING: Op[] = [
  ['contains', 'contém'],
  ['equals', 'é igual a'],
  ['notEquals', 'é diferente de'],
  ['startsWith', 'começa com'],
  ['endsWith', 'termina com'],
  ['isEmpty', 'está vazio'],
  ['isNotEmpty', 'não está vazio'],
];
const OPS_NUMBER: Op[] = [
  ['=', '='],
  ['!=', '≠'],
  ['>', '>'],
  ['>=', '≥'],
  ['<', '<'],
  ['<=', '≤'],
  ['isEmpty', 'está vazio'],
  ['isNotEmpty', 'não está vazio'],
];
const OPS_BOOLEAN: Op[] = [['is', 'é']];
const OPS_DATE: Op[] = [
  ['is', 'é'],
  ['not', 'não é'],
  ['after', 'depois de'],
  ['onOrAfter', 'em ou depois de'],
  ['before', 'antes de'],
  ['onOrBefore', 'em ou antes de'],
  ['isEmpty', 'está vazio'],
  ['isNotEmpty', 'não está vazio'],
];
const OPS_SELECT: Op[] = [
  ['equals', 'é'],
  ['notEquals', 'não é'],
  ['isEmpty', 'está vazio'],
  ['isNotEmpty', 'não está vazio'],
];

function opsFor(col?: GridColDef): Op[] {
  switch (col?.type) {
    case 'number':
      return OPS_NUMBER;
    case 'boolean':
      return OPS_BOOLEAN;
    case 'date':
    case 'dateTime':
      return OPS_DATE;
    case 'singleSelect':
      return OPS_SELECT;
    default:
      return OPS_STRING;
  }
}

const NO_VALUE_OPS = new Set(['isEmpty', 'isNotEmpty']);

/* ================================================================== */
/* Funções auxiliares                                                  */
/* ================================================================== */

const compare = (a: unknown, b: unknown): number => {
  if (a == null) return b == null ? 0 : -1;
  if (b == null) return 1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
  return String(a).localeCompare(String(b));
};

const dayKey = (v: unknown): string | null => {
  if (v == null || v === '') return null;
  const d = v instanceof Date ? v : new Date(v as string);
  if (Number.isNaN(d.getTime())) return null;
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
};

/** Retorna true/false, ou null se o filtro está incompleto (é ignorado). */
function matchItem(value: unknown, item: FilterItem, type: string): boolean | null {
  const { operator, value: raw } = item;
  const empty = value == null || value === '';
  if (operator === 'isEmpty') return empty;
  if (operator === 'isNotEmpty') return !empty;
  if (raw === '') return null;

  switch (type) {
    case 'number': {
      const n = Number(raw);
      if (Number.isNaN(n)) return null;
      if (typeof value !== 'number') return operator === '!=';
      switch (operator) {
        case '=': return value === n;
        case '!=': return value !== n;
        case '>': return value > n;
        case '>=': return value >= n;
        case '<': return value < n;
        case '<=': return value <= n;
      }
      return null;
    }
    case 'boolean':
      return Boolean(value) === (raw === 'true');
    case 'date':
    case 'dateTime': {
      const k = dayKey(value);
      if (k == null) return operator === 'not';
      switch (operator) {
        case 'is': return k === raw;
        case 'not': return k !== raw;
        case 'after': return k > raw;
        case 'onOrAfter': return k >= raw;
        case 'before': return k < raw;
        case 'onOrBefore': return k <= raw;
      }
      return null;
    }
    default: {
      const a = String(value ?? '').toLowerCase();
      const b = raw.toLowerCase();
      switch (operator) {
        case 'contains': return a.includes(b);
        case 'equals': return a === b;
        case 'notEquals': return a !== b;
        case 'startsWith': return a.startsWith(b);
        case 'endsWith': return a.endsWith(b);
      }
      return null;
    }
  }
}

function aggregate(values: unknown[], fn: AggregationFn): number | null {
  if (fn === 'count') return values.filter((v) => v != null).length;
  const nums = values.filter((v): v is number => typeof v === 'number');
  if (nums.length === 0) return null;
  switch (fn) {
    case 'sum': return nums.reduce((acc, n) => acc + n, 0);
    case 'avg': return nums.reduce((acc, n) => acc + n, 0) / nums.length;
    case 'min': return Math.min(...nums);
    case 'max': return Math.max(...nums);
  }
}

type Getter = (row: GridValidRowModel, field: string) => unknown;

function computeAggregates(
  leaves: GridValidRowModel[],
  model: AggregationModel,
  get: Getter,
): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  for (const [field, fn] of Object.entries(model)) {
    out[field] = aggregate(leaves.map((r) => get(r, field)), fn);
  }
  return out;
}

interface BuildCtx {
  groupBy: string[];
  aggModel: AggregationModel;
  isOpen: (id: string) => boolean;
  get: Getter;
}

function buildFlatRows(
  rows: GridValidRowModel[],
  ctx: BuildCtx,
  depth = 0,
  parentKey = '',
): GridValidRowModel[] {
  const { groupBy, aggModel, isOpen, get } = ctx;
  if (depth >= groupBy.length) {
    return rows.map((r) => ({ ...r, __kind: 'leaf' as RowKind, __depth: depth }));
  }

  const field = groupBy[depth];
  const groups = new Map<unknown, GridValidRowModel[]>();
  for (const row of rows) {
    const key = get(row, field);
    const list = groups.get(key);
    if (list) list.push(row);
    else groups.set(key, [row]);
  }

  const result: GridValidRowModel[] = [];
  for (const value of [...groups.keys()].sort(compare)) {
    const children = groups.get(value)!;
    const id = `${parentKey}/${field}:${String(value)}`;
    result.push({
      id,
      __kind: 'group' as RowKind,
      __depth: depth,
      __label: value == null || value === '' ? '(vazio)' : String(value),
      __count: children.length,
      ...computeAggregates(children, aggModel, get),
    });
    if (isOpen(id)) result.push(...buildFlatRows(children, ctx, depth + 1, id));
  }
  return result;
}

const toggleIn = (set: Set<string>, id: string) => {
  const next = new Set(set);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
};

/* ================================================================== */
/* Contexto usado pelo menu do cabeçalho                               */
/* ================================================================== */

interface MenuCtxValue {
  sortModel: GridSortModel;
  setSort: (field: string, dir: 'asc' | 'desc' | null) => void;
  openFilter: (field: string) => void;
  aggModel: AggregationModel;
  setAgg: (field: string, fn: AggregationFn | '') => void;
  groupBy: string[];
  toggleGroup: (field: string) => void;
  clearGroups: () => void;
  hideColumn: (field: string) => void;
  manageColumns: () => void;
}

const MenuCtx = createContext<MenuCtxValue | null>(null);

/* ================================================================== */
/* Menu do cabeçalho                                                   */
/* ================================================================== */

function ColumnMenu(props: GridColumnMenuProps) {
  const ctx = useContext(MenuCtx)!;
  const { hideMenu, colDef } = props;
  const field = colDef.field;
  const close = (e: React.SyntheticEvent) => (hideMenu as (e: React.SyntheticEvent) => void)(e);
  const act = (fn: () => void) => (e: React.SyntheticEvent) => {
    close(e);
    fn();
  };

  // Menu da coluna "Grupo"
  if (field === GROUP_FIELD) {
    return (
      <GridColumnMenuContainer {...props}>
        <MenuItem onClick={act(ctx.clearGroups)}>
          <ListItemIcon><CloseIcon fontSize="small" /></ListItemIcon>
          <ListItemText>Remover agrupamento</ListItemText>
        </MenuItem>
        <MenuItem onClick={act(ctx.manageColumns)}>
          <ListItemIcon><ViewColumnIcon fontSize="small" /></ListItemIcon>
          <ListItemText>Gerenciar colunas</ListItemText>
        </MenuItem>
      </GridColumnMenuContainer>
    );
  }

  const sortDir = ctx.sortModel.find((s) => s.field === field)?.sort ?? null;
  const sortable = colDef.sortable !== false;
  const isNumeric = colDef.type === 'number';
  const isGrouped = ctx.groupBy.includes(field);
  const label = colDef.headerName ?? field;

  return (
    <GridColumnMenuContainer {...props}>
      {sortable && [
        <MenuItem
          key="asc"
          selected={sortDir === 'asc'}
          onClick={act(() => ctx.setSort(field, sortDir === 'asc' ? null : 'asc'))}
        >
          <ListItemIcon><ArrowUpwardIcon fontSize="small" /></ListItemIcon>
          <ListItemText>Ordenar crescente</ListItemText>
        </MenuItem>,
        <MenuItem
          key="desc"
          selected={sortDir === 'desc'}
          onClick={act(() => ctx.setSort(field, sortDir === 'desc' ? null : 'desc'))}
        >
          <ListItemIcon><ArrowDownwardIcon fontSize="small" /></ListItemIcon>
          <ListItemText>Ordenar decrescente</ListItemText>
        </MenuItem>,
        <Divider key="d1" />,
      ]}

      <MenuItem onClick={act(() => ctx.openFilter(field))}>
        <ListItemIcon><FilterAltIcon fontSize="small" /></ListItemIcon>
        <ListItemText>Filtrar…</ListItemText>
      </MenuItem>

      {isNumeric && [
        <Divider key="d2" />,
        <Box
          key="agg"
          sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 2, py: 1 }}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <FunctionsIcon fontSize="small" sx={{ color: 'action.active' }} />
          <TextField
            select
            size="small"
            label="Agregação"
            sx={{ minWidth: 160 }}
            value={ctx.aggModel[field] ?? ''}
            onChange={(e) => ctx.setAgg(field, e.target.value as AggregationFn | '')}
          >
            <MenuItem value="">Nenhuma</MenuItem>
            {(Object.keys(AGG_LABELS) as AggregationFn[]).map((fn) => (
              <MenuItem key={fn} value={fn}>{AGG_LABELS[fn]}</MenuItem>
            ))}
          </TextField>
        </Box>,
      ]}

      <Divider />
      <MenuItem onClick={act(() => ctx.toggleGroup(field))}>
        <ListItemIcon><GroupWorkIcon fontSize="small" /></ListItemIcon>
        <ListItemText>{isGrouped ? `Remover agrupamento por ${label}` : `Agrupar por ${label}`}</ListItemText>
      </MenuItem>

      <Divider />
      <MenuItem onClick={act(() => ctx.hideColumn(field))}>
        <ListItemIcon><VisibilityOffIcon fontSize="small" /></ListItemIcon>
        <ListItemText>Ocultar coluna</ListItemText>
      </MenuItem>
      <MenuItem onClick={act(ctx.manageColumns)}>
        <ListItemIcon><ViewColumnIcon fontSize="small" /></ListItemIcon>
        <ListItemText>Gerenciar colunas</ListItemText>
      </MenuItem>
    </GridColumnMenuContainer>
  );
}

/* ================================================================== */
/* Componente principal                                                */
/* ================================================================== */

interface ProDataGridProps {
  rows: GridValidRowModel[];
  columns: GridColDef[];
  defaultGroupBy?: string[];
  defaultAggregation?: AggregationModel;
  defaultFilter?: FilterModel;
  defaultExpanded?: boolean;
  height?: number | string;
  loading?: boolean;
}

let filterIdSeq = 1;

export default function ProDataGrid({
  rows,
  columns,
  defaultGroupBy = [],
  defaultAggregation = {},
  defaultFilter,
  defaultExpanded = false,
  height = 520,
  loading,
}: ProDataGridProps) {
  const apiRef = useGridApiRef();
  const filterBtnRef = useRef<HTMLButtonElement>(null);

  const [groupBy, setGroupBy] = useState<string[]>(defaultGroupBy);
  const [aggModel, setAggModel] = useState<AggregationModel>(defaultAggregation);
  const [filterModel, setFilterModel] = useState<FilterModel>(
    defaultFilter ?? { logic: 'and', items: [] },
  );
  const [filterOpen, setFilterOpen] = useState(false);
  const [expandAll, setExpandAll] = useState(defaultExpanded);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [sortModel, setSortModel] = useState<GridSortModel>([]);
  const [search, setSearch] = useState('');
  const [visibility, setVisibility] = useState<GridColumnVisibilityModel>({});

  const colMap = useMemo(() => new Map(columns.map((c) => [c.field, c])), [columns]);

  const get: Getter = (row, field) => {
    const col = colMap.get(field);
    if (col?.valueGetter) {
      try {
        return (col.valueGetter as any)(row[field], row, col, apiRef);
      } catch {
        return row[field];
      }
    }
    return row[field];
  };

  const isOpen = (id: string) => (expandAll ? !collapsed.has(id) : expanded.has(id));
  const toggleRow = (id: string) =>
    expandAll ? setCollapsed((s) => toggleIn(s, id)) : setExpanded((s) => toggleIn(s, id));

  const resetExpansion = () => {
    setExpanded(new Set());
    setCollapsed(new Set());
  };

  /* ---------------- Ações usadas pelo menu e pela barra ---------------- */

  const activeFilters = filterModel.items.filter(
    (i) => NO_VALUE_OPS.has(i.operator) || i.value !== '',
  );

  const newFilterItem = (field: string): FilterItem => ({
    id: filterIdSeq++,
    field,
    operator: opsFor(colMap.get(field))[0][0],
    value: '',
  });

  const menuCtx: MenuCtxValue = {
    sortModel,
    setSort: (field, dir) => setSortModel(dir ? [{ field, sort: dir }] : []),
    openFilter: (field) => {
      setFilterModel((m) =>
        m.items.some((i) => i.field === field)
          ? m
          : { ...m, items: [...m.items, newFilterItem(field)] },
      );
      setFilterOpen(true);
    },
    aggModel,
    setAgg: (field, fn) =>
      setAggModel((prev) => {
        const next = { ...prev };
        if (fn === '') delete next[field];
        else next[field] = fn;
        return next;
      }),
    groupBy,
    toggleGroup: (field) => {
      setGroupBy((g) => (g.includes(field) ? g.filter((f) => f !== field) : [...g, field]));
      resetExpansion();
    },
    clearGroups: () => {
      setGroupBy([]);
      resetExpansion();
    },
    hideColumn: (field) => setVisibility((v) => ({ ...v, [field]: false })),
    manageColumns: () => apiRef.current?.showPreferences(GridPreferencePanelsValue.columns),
  };

  /* ---------- 1) filtros + busca -> 2) ordenação -> 3) agrupamento ---------- */

  const processedRows = useMemo(() => {
    const term = search.trim().toLowerCase();

    let leaves = rows.filter((row) => {
      if (term && !columns.some((c) => String(get(row, c.field) ?? '').toLowerCase().includes(term))) {
        return false;
      }
      const results = activeFilters
        .map((f) => matchItem(get(row, f.field), f, colMap.get(f.field)?.type ?? 'string'))
        .filter((r): r is boolean => r !== null);
      if (results.length === 0) return true;
      return filterModel.logic === 'and' ? results.every(Boolean) : results.some(Boolean);
    });

    if (sortModel.length > 0) {
      const { field, sort } = sortModel[0];
      leaves = [...leaves].sort((a, b) => {
        const res = compare(get(a, field), get(b, field));
        return sort === 'desc' ? -res : res;
      });
    }

    const flat = buildFlatRows(leaves, { groupBy, aggModel, isOpen, get });

    if (Object.keys(aggModel).length > 0) {
      flat.push({
        id: '__total__',
        __kind: 'total' as RowKind,
        __depth: 0,
        __label: 'Total',
        ...computeAggregates(leaves, aggModel, get),
      });
    }
    return flat;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, columns, search, filterModel, sortModel, groupBy, aggModel, expanded, collapsed, expandAll]);

  /* ---------------- Colunas ---------------- */

  const gridColumns = useMemo<GridColDef[]>(() => {
    const base = columns.map((col) => {
      const fn = aggModel[col.field];
      const filtered = activeFilters.some((f) => f.field === col.field);
      const title = col.headerName ?? col.field;
      return {
        ...col,
        headerName: `${title}${fn ? ` (${AGG_LABELS[fn].toLowerCase()})` : ''}${filtered ? ' •' : ''}`,
        // linhas de grupo/total guardam o valor agregado direto no campo
        ...(col.valueGetter
          ? {
              valueGetter: (v: any, row: any, c: any, api: any) =>
                row.__kind && row.__kind !== 'leaf'
                  ? row[col.field]
                  : (col.valueGetter as any)(v, row, c, api),
            }
          : {}),
      } as GridColDef;
    });

    if (groupBy.length === 0) return base;

    const groupCol: GridColDef = {
      field: GROUP_FIELD,
      headerName: groupBy.map((f) => colMap.get(f)?.headerName ?? f).join(' > '),
      width: 260,
      sortable: false,
      renderCell: (params) => {
        const row = params.row as GridValidRowModel;
        if (row.__kind === 'total') return <strong>{row.__label}</strong>;
        if (row.__kind === 'leaf') return null;
        return (
          <Box sx={{ display: 'flex', alignItems: 'center', pl: row.__depth * 2 }}>
            <IconButton
              size="small"
              onClick={(e) => {
                e.stopPropagation();
                toggleRow(row.id);
              }}
            >
              {isOpen(row.id) ? (
                <ExpandMoreIcon fontSize="small" />
              ) : (
                <ChevronRightIcon fontSize="small" />
              )}
            </IconButton>
            <span>
              {row.__label} ({row.__count})
            </span>
          </Box>
        );
      },
    };
    return [groupCol, ...base];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [columns, aggModel, groupBy, expanded, collapsed, expandAll, filterModel]);

  const columnVisibilityModel = useMemo(
    () => ({ ...visibility, ...Object.fromEntries(groupBy.map((f) => [f, false])) }),
    [visibility, groupBy],
  );

  /* ---------------- Painel de filtros ---------------- */

  const updateItem = (id: number, patch: Partial<FilterItem>) =>
    setFilterModel((m) => ({
      ...m,
      items: m.items.map((i) => (i.id === id ? { ...i, ...patch } : i)),
    }));

  const removeItem = (id: number) =>
    setFilterModel((m) => ({ ...m, items: m.items.filter((i) => i.id !== id) }));

  const renderValueInput = (item: FilterItem) => {
    const col = colMap.get(item.field);
    if (NO_VALUE_OPS.has(item.operator)) return <Box sx={{ width: 180 }} />;

    if (col?.type === 'boolean') {
      return (
        <TextField select size="small" label="Valor" sx={{ width: 180 }} value={item.value}
          onChange={(e) => updateItem(item.id, { value: e.target.value })}>
          <MenuItem value="true">Sim</MenuItem>
          <MenuItem value="false">Não</MenuItem>
        </TextField>
      );
    }
    if (col?.type === 'singleSelect' && Array.isArray(col.valueOptions)) {
      return (
        <TextField select size="small" label="Valor" sx={{ width: 180 }} value={item.value}
          onChange={(e) => updateItem(item.id, { value: e.target.value })}>
          {(col.valueOptions as any[]).map((o) => {
            const v = typeof o === 'object' ? o.value : o;
            const l = typeof o === 'object' ? o.label : o;
            return <MenuItem key={String(v)} value={String(v)}>{String(l)}</MenuItem>;
          })}
        </TextField>
      );
    }
    const inputType =
      col?.type === 'number' ? 'number'
      : col?.type === 'date' || col?.type === 'dateTime' ? 'date'
      : 'text';
    return (
      <TextField size="small" label="Valor" sx={{ width: 180 }} type={inputType}
        slotProps={{ inputLabel: { shrink: inputType === 'date' ? true : undefined } }}
        value={item.value}
        onChange={(e) => updateItem(item.id, { value: e.target.value })} />
    );
  };

  const chipLabel = (f: FilterItem) => {
    const col = colMap.get(f.field);
    const op = opsFor(col).find(([v]) => v === f.operator)?.[1] ?? f.operator;
    return `${col?.headerName ?? f.field} ${op}${NO_VALUE_OPS.has(f.operator) ? '' : ` "${f.value}"`}`;
  };

  /* ---------------- Render ---------------- */

  return (
    <MenuCtx.Provider value={menuCtx}>
      <Box sx={{ height, width: '100%', display: 'flex', flexDirection: 'column', gap: 1 }}>
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
          <TextField size="small" label="Buscar" value={search}
            onChange={(e) => setSearch(e.target.value)} />

          <Badge badgeContent={activeFilters.length} color="primary">
            <Button ref={filterBtnRef} size="small" variant="outlined"
              startIcon={<FilterAltIcon />} onClick={() => setFilterOpen(true)}>
              Filtros
            </Button>
          </Badge>

          <TextField select size="small" label="Agrupar por" sx={{ minWidth: 220 }}
            value={groupBy}
            onChange={(e) => {
              setGroupBy(e.target.value as unknown as string[]);
              resetExpansion();
            }}
            slotProps={{ select: { multiple: true } }}>
            {columns.map((c) => (
              <MenuItem key={c.field} value={c.field}>{c.headerName ?? c.field}</MenuItem>
            ))}
          </TextField>

          {groupBy.length > 0 && (
            <Button size="small" onClick={() => { resetExpansion(); setExpandAll((v) => !v); }}>
              {expandAll ? 'Recolher tudo' : 'Expandir tudo'}
            </Button>
          )}
        </Stack>

        {activeFilters.length > 0 && (
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            {activeFilters.map((f, idx) => (
              <Stack key={f.id} direction="row" spacing={1} alignItems="center">
                {idx > 0 && (
                  <Typography variant="caption" color="text.secondary">
                    {filterModel.logic === 'and' ? 'E' : 'OU'}
                  </Typography>
                )}
                <Chip size="small" label={chipLabel(f)} onDelete={() => removeItem(f.id)} />
              </Stack>
            ))}
            <Button size="small" onClick={() => setFilterModel((m) => ({ ...m, items: [] }))}>
              Limpar filtros
            </Button>
          </Stack>
        )}

        <Popover
          open={filterOpen}
          anchorEl={filterBtnRef.current}
          onClose={() => setFilterOpen(false)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        >
          <Stack spacing={1.5} sx={{ p: 2, minWidth: 640 }}>
            {filterModel.items.length === 0 && (
              <Typography variant="body2" color="text.secondary">
                Nenhum filtro. Clique em “Adicionar filtro”.
              </Typography>
            )}

            {filterModel.items.map((item, idx) => (
              <Stack key={item.id} direction="row" spacing={1} alignItems="center">
                <Box sx={{ width: 72 }}>
                  {idx === 0 ? (
                    <Typography variant="body2">Onde</Typography>
                  ) : idx === 1 ? (
                    <TextField select size="small" value={filterModel.logic}
                      onChange={(e) =>
                        setFilterModel((m) => ({ ...m, logic: e.target.value as 'and' | 'or' }))
                      }>
                      <MenuItem value="and">E</MenuItem>
                      <MenuItem value="or">OU</MenuItem>
                    </TextField>
                  ) : (
                    <Typography variant="body2">{filterModel.logic === 'and' ? 'E' : 'OU'}</Typography>
                  )}
                </Box>

                <TextField select size="small" label="Coluna" sx={{ width: 170 }} value={item.field}
                  onChange={(e) => {
                    const field = e.target.value;
                    updateItem(item.id, {
                      field,
                      operator: opsFor(colMap.get(field))[0][0],
                      value: '',
                    });
                  }}>
                  {columns.map((c) => (
                    <MenuItem key={c.field} value={c.field}>{c.headerName ?? c.field}</MenuItem>
                  ))}
                </TextField>

                <TextField select size="small" label="Operador" sx={{ width: 160 }} value={item.operator}
                  onChange={(e) => updateItem(item.id, { operator: e.target.value })}>
                  {opsFor(colMap.get(item.field)).map(([v, l]) => (
                    <MenuItem key={v} value={v}>{l}</MenuItem>
                  ))}
                </TextField>

                {renderValueInput(item)}

                <IconButton size="small" onClick={() => removeItem(item.id)}>
                  <DeleteOutlineIcon fontSize="small" />
                </IconButton>
              </Stack>
            ))}

            <Stack direction="row" spacing={1}>
              <Button size="small" startIcon={<AddIcon />}
                onClick={() =>
                  setFilterModel((m) => ({
                    ...m,
                    items: [...m.items, newFilterItem(columns[0]?.field ?? '')],
                  }))
                }>
                Adicionar filtro
              </Button>
              {filterModel.items.length > 0 && (
                <Button size="small" color="inherit"
                  onClick={() => setFilterModel((m) => ({ ...m, items: [] }))}>
                  Limpar tudo
                </Button>
              )}
            </Stack>
          </Stack>
        </Popover>

        <Box sx={{ flex: 1, minHeight: 0 }}>
          <DataGrid
            apiRef={apiRef}
            rows={processedRows}
            columns={gridColumns}
            loading={loading}
            getRowId={(r) => r.id}
            slots={{ columnMenu: ColumnMenu }}
            columnVisibilityModel={columnVisibilityModel}
            onColumnVisibilityModelChange={setVisibility}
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
    </MenuCtx.Provider>
  );
}
