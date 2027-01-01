import { MoveRight } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from '@/shared/lib/cn';

/** To another place in the app. */
export const To = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="text-accent hover:underline">
    {children}
  </Link>
);

interface TableProps {
  head: readonly string[];
  rows: readonly (readonly ReactNode[])[];
  /** When the first column is not the name of its row. */
  isPlain?: boolean;
}

/** Small and always complete, so it needs nothing of the tables that the user works with. */
export const Table = ({ head, rows, isPlain = false }: TableProps) => (
  <table className="mb-3 w-full border-collapse text-base">
    <thead>
      <tr className="border-b border-line text-left text-xs text-fg-faint">
        {head.map((name) => (
          <th key={name} scope="col" className="py-1.5 pr-4 font-medium last:pr-0">
            {name}
          </th>
        ))}
      </tr>
    </thead>
    <tbody>
      {rows.map((cells, row) => (
        <tr key={row} className="border-b border-line align-baseline">
          {cells.map((cell, column) => (
            <td
              key={column}
              className={cn('py-2 pr-4 last:pr-0', column === 0 && !isPlain && 'font-medium')}
            >
              {cell}
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  </table>
);

/** What is done one after the other. */
export const Steps = ({ steps }: { steps: readonly string[] }) => (
  <ol className="mb-3 flex flex-wrap items-center gap-1.5 text-base">
    {steps.map((step, index) => (
      <Fragment key={step}>
        {index > 0 && (
          <li aria-hidden className="text-fg-faint">
            <MoveRight size={14} />
          </li>
        )}
        <li className="rounded-md border border-line bg-raised px-2 py-1">{step}</li>
      </Fragment>
    ))}
  </ol>
);

/** The frame around a picture. */
export const Picture = ({ label, children }: { label: string; children: ReactNode }) => (
  <div
    role="img"
    aria-label={label}
    className="mb-3 rounded-lg border border-line bg-panel px-4 py-3 text-base"
  >
    {children}
  </div>
);
