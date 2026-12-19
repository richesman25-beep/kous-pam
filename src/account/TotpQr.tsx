import { useMemo } from 'react';
import { create } from 'qrcode';

export function TotpQr({ uri, label }: { uri: string; label: string }) {
  const { path, size } = useMemo(() => {
    const { modules } = create(uri, { errorCorrectionLevel: 'M' });
    const commands: string[] = [];
    for (let row = 0; row < modules.size; row++) {
      for (let column = 0; column < modules.size; column++) {
        if (modules.get(row, column))
          commands.push(`M${column} ${row}h1v1h-1z`);
      }
    }
    return { path: commands.join(''), size: modules.size + 8 };
  }, [uri]);
  return (
    <svg
      className="account-qr"
      viewBox={`-4 -4 ${size} ${size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      <rect x="-4" y="-4" width={size} height={size} fill="white" />
      <path d={path} fill="#101820" />
    </svg>
  );
}
