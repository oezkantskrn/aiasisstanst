import React from 'react';

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    const k = `${keyPrefix}-${i}`;
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return <strong key={k}>{tok.slice(2, -2)}</strong>;
    }
    if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
      return <em key={k}>{tok.slice(1, -1)}</em>;
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={k}
          className="mono"
          style={{
            background: 'rgba(20, 20, 19, 0.06)',
            padding: '1px 5px',
            borderRadius: 5,
            fontSize: '0.9em',
          }}
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={k}>{tok}</React.Fragment>;
  });
}

export function SafeMarkdown({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const nodes: React.ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (key: string) => {
    if (listItems.length === 0) return;
    nodes.push(
      <ul key={key} style={{ margin: '6px 0', paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 3 }}>
        {listItems.map((item, idx) => (
          <li key={`${key}-${idx}`}>{renderInline(item, `${key}-${idx}`)}</li>
        ))}
      </ul>,
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    const k = `ln-${idx}`;

    if (line.startsWith('- ') || line.startsWith('• ')) {
      listItems.push(line.slice(2));
      return;
    }
    flushList(`ul-${idx}`);

    if (!line) {
      nodes.push(<div key={k} style={{ height: 6 }} />);
      return;
    }
    if (line === '---') {
      nodes.push(
        <hr key={k} style={{ border: 'none', borderTop: '1px solid var(--border-subtle)', margin: '8px 0' }} />,
      );
      return;
    }
    if (line.startsWith('> ')) {
      nodes.push(
        <blockquote
          key={k}
          style={{
            margin: '4px 0',
            padding: '6px 10px',
            borderLeft: '3px solid var(--brand)',
            background: 'rgba(15, 92, 82, 0.05)',
            borderRadius: '0 6px 6px 0',
            fontSize: '0.94em',
          }}
        >
          {renderInline(line.slice(2), k)}
        </blockquote>,
      );
      return;
    }
    if (line.startsWith('### ')) {
      nodes.push(
        <h4 key={k} style={{ marginTop: 6, marginBottom: 2 }}>{renderInline(line.slice(4), k)}</h4>,
      );
      return;
    }
    if (line.startsWith('## ')) {
      nodes.push(
        <h3 key={k} style={{ marginTop: 6, marginBottom: 2 }}>{renderInline(line.slice(3), k)}</h3>,
      );
      return;
    }
    if (line.startsWith('# ')) {
      nodes.push(
        <h3 key={k} style={{ marginTop: 6, marginBottom: 2 }}>{renderInline(line.slice(2), k)}</h3>,
      );
      return;
    }
    nodes.push(
      <div key={k}>{renderInline(rawLine, k)}</div>,
    );
  });

  flushList('ul-end');
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>{nodes}</div>;
}
