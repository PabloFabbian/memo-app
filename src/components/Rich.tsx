'use client';

import { useMemo } from 'react';
import { parseBlocks, parseInline, type Block, type Inline as InlineNode } from '@/lib/format';
import { hostOf, matchRanges, pathPreview } from '@/lib/text';

export function Marked({ text, query }: { text: string; query: string }) {
  const ranges = query ? matchRanges(text, query) : [];
  if (ranges.length === 0) return <>{text}</>;
  const out: React.ReactNode[] = [];
  let at = 0;
  ranges.forEach(([from, to], i) => {
    if (from > at) out.push(text.slice(at, from));
    out.push(
      <mark key={i} className="hl">
        {text.slice(from, to)}
      </mark>,
    );
    at = to;
  });
  if (at < text.length) out.push(text.slice(at));
  return <>{out}</>;
}

function Nodes({ nodes, query }: { nodes: InlineNode[]; query: string }) {
  return (
    <>
      {nodes.map((n, i) => {
        switch (n.t) {
          case 'text':
            return <Marked key={i} text={n.v} query={query} />;
          case 'url':
            return (
              <a key={i} href={n.v} target="_blank" rel="noopener noreferrer" className="break-all underline decoration-line-strong underline-offset-2 hover:decoration-fg">
                {hostOf(n.v)}
                <span className="text-muted">{pathPreview(n.v, 48)}</span>
              </a>
            );
          case 'code':
            return (
              <code key={i} className="rcode">
                {n.v}
              </code>
            );
          case 'b':
            return (
              <b key={i}>
                <Nodes nodes={n.c} query={query} />
              </b>
            );
          case 'i':
            return (
              <i key={i}>
                <Nodes nodes={n.c} query={query} />
              </i>
            );
          case 's':
            return (
              <s key={i}>
                <Nodes nodes={n.c} query={query} />
              </s>
            );
        }
      })}
    </>
  );
}

function BlockView({ block, query }: { block: Block; query: string }) {
  switch (block.t) {
    case 'line':
      return <div className="rl">{block.c.length === 0 ? <br /> : <Nodes nodes={block.c} query={query} />}</div>;
    case 'bullet':
      return (
        <div className="rb" data-m="•">
          <Nodes nodes={block.c} query={query} />
        </div>
      );
    case 'number':
      return (
        <div className="rb n" data-m={`${block.n}.`}>
          <Nodes nodes={block.c} query={query} />
        </div>
      );
    case 'quote':
      return (
        <blockquote className="rq">{block.c.length === 0 ? <br /> : <Nodes nodes={block.c} query={query} />}</blockquote>
      );
    case 'pre':
      return <pre className="rpre">{block.v}</pre>;
  }
}

export function Rich({ text, query = '' }: { text: string; query?: string }) {
  const blocks = useMemo(() => parseBlocks(text), [text]);
  return (
    <>
      {blocks.map((block, i) => (
        <BlockView key={i} block={block} query={query} />
      ))}
    </>
  );
}

export function Inline({ text, query = '' }: { text: string; query?: string }) {
  const nodes = useMemo(() => parseInline(text), [text]);
  return <Nodes nodes={nodes} query={query} />;
}
