function splitBlocks(text: string): Array<{ type: "p" | "code"; lang?: string; text: string }> {
  const parts = text.split(/```/);
  const blocks: Array<{ type: "p" | "code"; lang?: string; text: string }> = [];
  parts.forEach((part, index) => {
    if (index % 2 === 1) {
      const newline = part.indexOf("\n");
      const lang = newline === -1 ? "" : part.slice(0, newline).trim();
      const body = newline === -1 ? part : part.slice(newline + 1);
      blocks.push({ type: "code", lang, text: body.replace(/\n$/, "") });
    } else if (part) {
      blocks.push({ type: "p", text: part });
    }
  });
  return blocks;
}

function inline(text: string): Array<string | { code: string } | { strong: string }> {
  const tokens: Array<string | { code: string } | { strong: string }> = [];
  const regex = /(`[^`]+`|\*\*[^*]+\*\*)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text))) {
    if (match.index > last) tokens.push(text.slice(last, match.index));
    const value = match[0];
    if (value.startsWith("`")) tokens.push({ code: value.slice(1, -1) });
    else tokens.push({ strong: value.slice(2, -2) });
    last = match.index + value.length;
  }
  if (last < text.length) tokens.push(text.slice(last));
  return tokens;
}

export function Markdown({ text }: { text: string }) {
  return (
    <div className="md">
      {splitBlocks(text).map((block, i) => {
        if (block.type === "code") {
          return (
            <pre key={i} className="md-code">
              <code>{block.text}</code>
            </pre>
          );
        }
        return block.text.split(/\n\n+/).map((para, j) => (
          <p key={`${i}-${j}`}>
            {inline(para).map((token, k) => {
              if (typeof token === "string") return <span key={k}>{token}</span>;
              if ("code" in token) return <code key={k}>{token.code}</code>;
              return <strong key={k}>{token.strong}</strong>;
            })}
          </p>
        ));
      })}
    </div>
  );
}
