import { ChevronLeft, ChevronRight } from 'lucide-react';

interface Column {
  key: string;
  label?: string;
  header?: string;
  render?: (row: any) => React.ReactNode;
}

interface DataTableProps {
  columns: Column[];
  data: any[];
  loading?: boolean;
  onPageChange?: (page: number) => void;
  page?: number;
  totalPages?: number;
}

export const DataTable = ({
  columns,
  data,
  loading,
  page = 1,
  totalPages = 1,
  onPageChange,
}: DataTableProps) => (
  <div className="glass-table-wrap">
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse">
        <thead className="glass-table-head">
          <tr className="border-b border-dark-700/70">
            {columns.map((col) => (
              <th
                key={col.key}
                className="px-4 py-3 text-[11px] font-semibold text-dark-400 uppercase tracking-wider whitespace-nowrap"
              >
                {col.label ?? col.header ?? ''}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className={`divide-y divide-dark-700/45 ${!loading && data.length > 0 ? 'table-fade-in' : ''}`}>
          {loading ? (
            <tr>
              <td colSpan={columns.length} className="text-center py-12 text-sm text-dark-400">
                <div className="inline-flex items-center gap-2">
                  <span className="w-4 h-4 rounded-full border-2 border-primary-500 border-t-transparent animate-spin" />
                  <span>Loading records...</span>
                </div>
              </td>
            </tr>
          ) : data.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="text-center py-12 text-sm text-dark-400">
                No records found
              </td>
            </tr>
          ) : (
            data.map((row, i) => (
              <tr key={row._id || i} className="glass-table-row">
                {columns.map((col) => (
                  <td key={col.key} className="px-4 py-3 text-sm text-dark-100">
                    {col.render ? col.render(row) : row[col.key]}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
    {totalPages > 1 && (
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-t border-dark-700/70 glass-table-head">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange?.(page - 1)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-dark-700/80 text-dark-200 hover:bg-dark-700/50 disabled:opacity-40 disabled:pointer-events-none transition-colors"
        >
          <ChevronLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Previous</span>
        </button>
        <span className="text-xs text-dark-400 tabular-nums">
          Page <span className="font-semibold text-dark-100">{page}</span> of{' '}
          <span className="font-semibold text-dark-100">{totalPages}</span>
        </span>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange?.(page + 1)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-dark-700/80 text-dark-200 hover:bg-dark-700/50 disabled:opacity-40 disabled:pointer-events-none transition-colors"
        >
          <span>Next</span>
          <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.75} />
        </button>
      </div>
    )}
  </div>
);
