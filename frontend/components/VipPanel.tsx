"use client";

export interface VipCustomer {
  id: string;
  name: "Pam" | "Ink" | "Guitar";
  isActive: boolean;
  bonus: number;
  inactiveImg?: string; 
  activeImg?: string;   
}

interface VipPanelProps {
  vips: VipCustomer[];
}

export default function VipPanel({ vips }: VipPanelProps) {
  return (
    <aside
      aria-label="VIP Customers"
      className="fixed right-8 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-3"
    >
      <h3 className="text-accent font-bold text-lg tracking-wide">VIP</h3>

      <div className="flex flex-col gap-3.5">
        {vips.map((vip) => {
          const currentImg = vip.isActive ? vip.activeImg : vip.inactiveImg;

          return (
            <div
              key={vip.id}
              className={`relative w-28 h-28 rounded-2xl bg-card shadow-card backdrop-blur-sm flex flex-col items-center justify-center transition-all duration-300 select-none ${
                vip.isActive
                  ? "ring-2 ring-accent scale-110 opacity-100"
                  : "opacity-50 grayscale"
              }`}
            >
              {/* Status Indicator Dot (Top-Right) */}
              <span
                className={`absolute top-2 right-2 w-2.5 h-2.5 rounded-full transition-colors ${
                  vip.isActive ? "bg-online animate-ping" : "bg-foreground/25"
                }`}
              />

              {/* VIP Portrait (Supports real PNG/SVG images or fallback initial) */}
              {currentImg ? (
                <img
                  src={currentImg}
                  alt={vip.name}
                  className="w-16 h-16 object-contain mb-1 transition-transform duration-300"
                />
              ) : (
                <div
                  className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold mb-1 transition-colors ${
                    vip.isActive
                      ? "bg-accent text-white"
                      : "bg-foreground/10 text-foreground/60"
                  }`}
                >
                  {vip.name[0]}
                </div>
              )}

              {/* VIP Name */}
              <span className="text-xs font-bold text-accent tracking-tight">
                {vip.name}
              </span>

              {/* Bonus Label */}
              <span className="text-[10px] font-bold opacity-80">
                {vip.isActive ? `+${vip.bonus}g!` : `${vip.bonus}g`}
              </span>
            </div>
          );
        })}
      </div>
    </aside>
  );
}