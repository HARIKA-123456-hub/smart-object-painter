import React, { forwardRef, memo } from 'react';

/**
 * StableCanvas - A canvas component that never re-renders
 * This prevents React from trying to reconcile the canvas element,
 * which was causing insertBefore errors during state updates.
 */
export const StableCanvas = memo(
  forwardRef<HTMLCanvasElement, React.CanvasHTMLAttributes<HTMLCanvasElement>>(
    (props, ref) => {
      return (
        <canvas
          {...props}
          ref={ref}
          style={{ display: 'none', ...props.style }}
        />
      );
    }
  ),
  // Never re-render this component
  () => true
);

StableCanvas.displayName = 'StableCanvas';

