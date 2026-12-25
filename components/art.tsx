import { Utensils } from "lucide-react";
export function Plate({ id }: { id: string }) {
  const oats = id === "oat-bowl",
    rice = id === "rice-bowl";
  if (!oats && !rice && id !== "salad")
    return (
      <span className="tile plate">
        <Utensils />
      </span>
    );
  return (
    <svg viewBox="0 0 100 100" className="plate" aria-hidden>
      <rect width="100" height="100" fill={oats ? "#e7d4b9" : rice ? "#d7dfcf" : "#eddbcb"} />
      <circle cx="53" cy="54" r="44" fill="#45311f" opacity=".2" />
      <circle cx="50" cy="50" r="44" fill="#fbf8ec" />
      <circle cx="50" cy="50" r="37" fill={oats ? "#d2a268" : rice ? "#efe1c8" : "#608242"} />
      {Array.from({ length: 55 }, (_, i) => {
        const a = i * 2.4,
          r = Math.sqrt(i) * 4.5,
          x = 50 + r * Math.cos(a),
          y = 50 + r * Math.sin(a);
        return (
          <ellipse
            key={i}
            cx={x}
            cy={y}
            rx={oats ? 4 : rice ? 3 : 7}
            ry={oats ? 2 : rice ? 1.3 : 5}
            transform={"rotate(" + i * 113 + " " + x + " " + y + ")"}
            fill={
              (oats
                ? ["#e3b87d", "#b38145", "#f3d193"]
                : rice
                  ? ["#fff6dc", "#d5b88f", "#fff"]
                  : ["#385632", "#8eb652", "#c6d48d"])[i % 3]
            }
          />
        );
      })}
      {oats ? (
        <>
          {[0, 1, 2, 3, 4].map((i) => (
            <g key={i} transform={"rotate(" + i * 32 + " 50 50)"}>
              <circle cx="29" cy="58" r="10" fill="#fcdf97" stroke="#cb9249" strokeWidth="1.3" />
              <circle cx="29" cy="58" r="4" fill="#d49940" />
            </g>
          ))}
          {[0, 1, 2, 3, 4].map((i) => (
            <circle
              key={i}
              cx={55 + (i % 3) * 9}
              cy={55 + Math.sin(i * 2) * 12}
              r="5"
              fill="#754027"
            />
          ))}
        </>
      ) : (
        <>
          {[
            [23, 47],
            [43, 28],
            [69, 63],
            [54, 76],
            [76, 43],
          ].map(([x, y]) => (
            <g key={x}>
              <circle cx={x} cy={y} r="8" fill="#c23e1f" />
              <circle cx={x + 1} cy={y - 1} r="5" fill="#f57841" />
              <circle cx={x - 1} cy={y - 2} r="2" fill="#ffe694" />
            </g>
          ))}
          {rice ? (
            <g transform="rotate(-28 50 50)">
              {[0, 1, 2, 3].map((i) => (
                <g key={i}>
                  <rect
                    x="26"
                    y={30 + i * 10}
                    width="42"
                    height="10"
                    rx="5"
                    fill="#e9a358"
                    stroke="#9c502e"
                    strokeWidth="2"
                  />
                  <path
                    d={"M33 " + (34 + i * 10) + "h27"}
                    stroke="#99501b"
                    strokeDasharray="3 6"
                    strokeWidth="4"
                  />
                </g>
              ))}
            </g>
          ) : (
            <>
              {[
                [43, 46],
                [64, 32],
                [33, 65],
                [58, 59],
                [38, 32],
                [73, 54],
              ].map(([x, y]) => (
                <rect
                  key={x}
                  x={x}
                  y={y}
                  width="10"
                  height="9"
                  rx="2"
                  transform={"rotate(30 " + x + " " + y + ")"}
                  fill="#fff8df"
                />
              ))}
            </>
          )}
        </>
      )}
      <path d="M50 52Q31 50 40 39Q52 38 50 52Q52 36 64 41Q63 51 50 52" fill="#477835" />
    </svg>
  );
}
export function Waves() {
  return (
    <svg className="waves" viewBox="0 0 420 260" fill="none" preserveAspectRatio="none" aria-hidden>
      {Array.from({ length: 32 }, (_, i) => (
        <path
          key={i}
          d={
            "M " +
            (0 + i * 8) +
            " 280 C 330 " +
            (170 - i * 6) +
            " 110 " +
            (65 + i * 6) +
            " 455 " +
            (-62 + i * 6)
          }
          stroke="currentColor"
          strokeWidth=".95"
        />
      ))}
    </svg>
  );
}
