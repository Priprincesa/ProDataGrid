# ProDataGrid

Componente de DataGrid com agrupamento de linhas, agregação e busca,
construído sobre o `@mui/x-data-grid` (Community, MIT).

## Como rodar

```bash
npm install
npm run dev
```

Abra o endereço mostrado no terminal (normalmente http://localhost:5173).

## Uso

```tsx
<ProDataGrid
  rows={rows}
  columns={columns}
  defaultGroupBy={['commodity']}
  defaultAggregation={{ quantity: 'sum' }}
/>
```
