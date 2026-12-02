import ProDataGrid from './components/ProDataGrid';
import type { GridColDef } from '@mui/x-data-grid';

const columns: GridColDef[] = [
  { field: 'commodity', headerName: 'Commodity', width: 160 },
  { field: 'status', headerName: 'Status', width: 120 },
  { field: 'quantity', headerName: 'Quantity', type: 'number', width: 120 },
  { field: 'unitPrice', headerName: 'Unit Price', type: 'number', width: 120 },
  { field: 'isFilled', headerName: 'Is Filled', type: 'boolean', width: 110 },
  { field: 'date', headerName: 'Data', type: 'date', width: 130 },
];

const commodities = ['Milho', 'Soja', 'Café', 'Trigo'];
const statuses = ['Aberto', 'Parcial', 'Concluído'];

const rows = Array.from({ length: 60 }, (_, i) => ({
  id: i + 1,
  commodity: commodities[i % commodities.length],
  status: statuses[i % statuses.length],
  quantity: ((i * 37) % 900) + 100,
  unitPrice: ((i * 53) % 9000) / 100 + 5,
  isFilled: i % 3 === 0,
  date: new Date(2026, i % 12, (i % 27) + 1),
}));

export default function App() {
  return (
    <div style={{ padding: 24 }}>
      <ProDataGrid
        rows={rows}
        columns={columns}
        defaultGroupBy={['commodity']}
        defaultAggregation={{ quantity: 'sum' }}
      />
    </div>
  );
}
