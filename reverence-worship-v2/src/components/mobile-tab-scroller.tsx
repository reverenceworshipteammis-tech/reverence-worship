"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, type LucideIcon } from "lucide-react";

type TabOption = {
  id: string;
  label: string;
  mobileLabel?: string;
  icon?: LucideIcon;
};

export function MobileTabScroller({
  tabs,
  value,
  onChange,
}: {
  tabs: readonly TabOption[];
  value: string;
  onChange: (value: string) => void;
}) {
  const navRef = useRef<HTMLDivElement | null>(null);
  const [canScrollBack, setCanScrollBack] = useState(false);
  const [canScrollMore, setCanScrollMore] = useState(false);

  useEffect(() => {
    const measure = () => {
      if (!navRef.current) {
        setCanScrollMore(false);
        return;
      }
      const { scrollWidth, clientWidth, scrollLeft } = navRef.current;
      const hasOverflow = scrollWidth > clientWidth + 4;
      const isAtEnd = scrollLeft + clientWidth >= scrollWidth - 4;
      setCanScrollBack(hasOverflow && scrollLeft > 4);
      setCanScrollMore(hasOverflow && !isAtEnd);
    };

    const nav = navRef.current;
    const selected = nav?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (nav && selected) {
      nav.scrollLeft += selected.getBoundingClientRect().left - nav.getBoundingClientRect().left
        - (nav.clientWidth - selected.offsetWidth) / 2;
    }
    measure();
    const observer = new ResizeObserver(measure);
    if (nav) observer.observe(nav);
    nav?.addEventListener("scroll", measure);
    window.addEventListener("resize", measure);

    return () => {
      observer.disconnect();
      nav?.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [tabs.length, value]);

  function scrollTabs(direction: number) {
    if (!navRef.current) return;
    navRef.current.scrollBy({ left: direction * navRef.current.clientWidth * 0.7, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }

  return (
    <div className="relative">
      {canScrollBack ? (
        <button type="button" onClick={() => scrollTabs(-1)} aria-label="Previous sections"
          className="absolute left-0 top-1/2 z-10 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-white text-blue-700 shadow-md ring-1 ring-slate-200">
          <ChevronLeft className="size-4" aria-hidden />
        </button>
      ) : null}
      <div
        ref={navRef}
        className="flex gap-1.5 overflow-x-auto overscroll-x-contain px-2 py-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const selected = value === tab.id;
          return (
            <button
              key={tab.id}
              aria-pressed={selected}
              type="button"
              onClick={() => onChange(tab.id)}
              className={`flex min-h-12 min-w-[76px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition ${
                selected ? "bg-blue-600 text-white shadow-sm" : "bg-slate-100 text-slate-700 hover:bg-blue-50 hover:text-blue-700"
              }`}
            >
              {Icon ? <Icon className="size-4" aria-hidden="true" /> : null}
              <span className="leading-none whitespace-nowrap">{tab.mobileLabel ?? tab.label}</span>
            </button>
          );
        })}
      </div>
      {canScrollMore ? (
        <button
          type="button"
          onClick={() => scrollTabs(1)}
          className="absolute right-0 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-white text-blue-700 shadow-md ring-1 ring-slate-200"
          aria-label="Next sections"
        >
          <ChevronRight className="size-4" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
