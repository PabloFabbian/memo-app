import type { TextareaHTMLAttributes } from 'react';

export type AutoGrowProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'rows'> & {
  value: string;
  minRows?: number;
};

export function AutoGrow({ value, minRows = 8, className = '', ...rest }: AutoGrowProps) {
  return (
    <span className="grid grid-cols-[minmax(0,1fr)]">
      <span aria-hidden="true" className={`${className} invisible col-start-1 row-start-1 break-words whitespace-pre-wrap`} style={{ minHeight: `calc(${minRows}lh + 1.375rem)` }}>
        {`${value} `}
      </span>
      <textarea {...rest} value={value} rows={1} className={`${className} col-start-1 row-start-1 resize-none overflow-hidden`} />
    </span>
  );
}
