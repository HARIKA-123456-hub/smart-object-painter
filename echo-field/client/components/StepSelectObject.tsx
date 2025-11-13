import { DetectedObject } from '@/lib/image-processing';
import { Check } from 'lucide-react';

interface StepSelectObjectProps {
  objects: DetectedObject[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function StepSelectObject({ objects, selectedId, onSelect }: StepSelectObjectProps) {
  if (objects.length === 0) {
    return (
      <p className="text-center text-muted-foreground py-4">
        No objects detected. Try detecting objects first.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <label className="block text-sm font-medium text-foreground">Select an object to paint:</label>
      <div className="grid grid-cols-2 gap-2 max-h-64 overflow-y-auto">
        {objects.map((obj) => (
          <button
            key={obj.id}
            onClick={() => onSelect(obj.id)}
            className={`relative p-3 rounded-lg border-2 transition-all text-left ${
              selectedId === obj.id
                ? 'border-primary bg-blue-50'
                : 'border-border bg-gray-50 hover:border-border/50'
            }`}
          >
            <div className="font-medium text-sm capitalize text-foreground">{obj.class}</div>
            <div className="text-xs text-muted-foreground mt-1">
              {Math.round(obj.confidence * 100)}% confidence
            </div>
            {selectedId === obj.id && (
              <div className="absolute top-2 right-2 w-5 h-5 bg-primary rounded-full flex items-center justify-center">
                <Check className="w-3 h-3 text-white" />
              </div>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
