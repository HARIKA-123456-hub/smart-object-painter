import { useRef, useState, useEffect } from 'react';

interface BeforeAfterSliderProps {
  beforeImage: string;
  afterImage: string;
  title?: string;
}

export function BeforeAfterSlider({
  beforeImage,
  afterImage,
  title = 'Before & After',
}: BeforeAfterSliderProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isSliding, setIsSliding] = useState(false);
  const [sliderPosition, setSliderPosition] = useState(50);

  const handleMouseDown = () => setIsSliding(true);
  const handleMouseUp = () => setIsSliding(false);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isSliding || !containerRef.current) return;

      const rect = containerRef.current.getBoundingClientRect();
      const newPosition = ((e.clientX - rect.left) / rect.width) * 100;
      setSliderPosition(Math.max(0, Math.min(100, newPosition)));
    };

    if (isSliding) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
      return () => {
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
      };
    }
  }, [isSliding]);

  return (
    <div className="space-y-3">
      {title && (
        <h3 className="font-semibold text-foreground">{title}</h3>
      )}
      <div
        ref={containerRef}
        className="relative w-full bg-gray-100 rounded-lg overflow-hidden cursor-col-resize shadow-sm border border-border"
        onMouseDown={handleMouseDown}
        style={{ aspectRatio: '4/3' }}
      >
        {/* After image (background) */}
        <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${afterImage})` }} />

        {/* Before image (foreground) */}
        <div
          className="absolute inset-0 bg-cover bg-center overflow-hidden"
          style={{
            backgroundImage: `url(${beforeImage})`,
            width: `${sliderPosition}%`,
          }}
        />

        {/* Slider handle */}
        <div
          className="absolute top-0 bottom-0 w-1 bg-primary cursor-col-resize"
          style={{ left: `${sliderPosition}%` }}
          onMouseDown={handleMouseDown}
        />

        {/* Handle icon */}
        <div
          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-12 h-12 bg-white rounded-full shadow-lg flex items-center justify-center border-2 border-primary pointer-events-none"
          style={{ left: `${sliderPosition}%` }}
        >
          <svg className="w-5 h-5 text-primary" fill="currentColor" viewBox="0 0 24 24">
            <path d="M15 18l-6-6 6-6" stroke="currentColor" strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M9 18l6-6-6-6" stroke="currentColor" strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>

        {/* Labels */}
        <div className="absolute top-3 left-3 bg-white/90 backdrop-blur px-3 py-1 rounded text-xs font-semibold text-foreground shadow-sm">
          Before
        </div>
        <div className="absolute top-3 right-3 bg-white/90 backdrop-blur px-3 py-1 rounded text-xs font-semibold text-foreground shadow-sm">
          After
        </div>
      </div>
    </div>
  );
}
