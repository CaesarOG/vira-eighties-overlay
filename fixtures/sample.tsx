import React, { useEffect, useMemo, useState, type ReactNode } from 'react';

interface CardProps {
  title: string;
  count?: number;
  onSelect: (id: number) => void;
  children?: ReactNode;
}

const styles = { card: { padding: 8, color: '#89ddff' } } as const;

export function Card({ title, count = 0, onSelect, children }: CardProps): JSX.Element {
  const [open, setOpen] = useState<boolean>(false);
  const label = useMemo(() => `${title} (${count})`, [title, count]);

  useEffect(() => {
    document.title = label;
    return () => void (document.title = '');
  }, [label]);

  return (
    <section className="card" style={styles.card} data-open={open} aria-label={label}>
      {/* a JSX comment */}
      <h2 onClick={() => setOpen((v) => !v)}>
        {title} &amp; friends <small>{count > 9 ? '9+' : count}</small>
      </h2>
      {open && (
        <ul>
          {[1, 2, 3].map((id) => (
            <li key={id} onClick={() => onSelect(id)}>
              Item #{id}: <Badge tone="info" {...{ id }} />
            </li>
          ))}
        </ul>
      )}
      <>
        plain text child with 'quotes' and numbers 42
        {children ?? <em>nothing here</em>}
      </>
      <input type="text" disabled value={label} onChange={(e) => console.log(e.target.value)} />
    </section>
  );
}

const Badge: React.FC<{ tone: 'info' | 'warn'; id: number }> = ({ tone, id }) => (
  <span className={`badge badge-${tone}`}>{id}</span>
);

export default Card;
