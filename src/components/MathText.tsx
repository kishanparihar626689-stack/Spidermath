import React from 'react';
import katex from 'katex';

interface MathBlockProps {
  latex: string;
  displayMode?: boolean;
  className?: string;
}

export const MathBlock: React.FC<MathBlockProps> = ({
  latex,
  displayMode = false,
  className = '',
}) => {
  const cleanLatex = (latex || '').replace(/^\$\$|\$\$$/g, '').replace(/^\$|\$$/g, '').trim();
  let html = '';
  try {
    html = katex.renderToString(cleanLatex, {
      displayMode,
      throwOnError: false,
      strict: false,
    });
  } catch {
    html = cleanLatex;
  }

  return (
    <span
      className={`inline-block align-middle max-w-full overflow-x-auto ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};

interface MathTextProps {
  text: string;
  className?: string;
}

export const MathText: React.FC<MathTextProps> = ({ text, className = '' }) => {
  if (!text) return null;

  // Split by $$...$$ or $...$
  const tokens = text.split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g);

  return (
    <span className={className}>
      {tokens.map((token, idx) => {
        if (token.startsWith('$$') && token.endsWith('$$')) {
          return (
            <span key={idx} className="block my-2 overflow-x-auto">
              <MathBlock latex={token.slice(2, -2)} displayMode={true} />
            </span>
          );
        }
        if (token.startsWith('$') && token.endsWith('$')) {
          return <MathBlock key={idx} latex={token.slice(1, -1)} displayMode={false} />;
        }
        return <React.Fragment key={idx}>{token}</React.Fragment>;
      })}
    </span>
  );
};
