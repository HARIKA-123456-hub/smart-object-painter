import { Download, Loader2, AlertCircle } from 'lucide-react';

interface StepApplyColorProps {
  isPainting: boolean;
  isPainted: boolean;
  onApply: () => void;
  onDownload: () => void;
  error?: string;
}

export function StepApplyColor({ isPainting, isPainted, onApply, onDownload, error }: StepApplyColorProps) {
  if (error) {
    return (
      <div className="flex items-center gap-3 p-4 bg-red-50 border border-red-200 rounded-lg">
        <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0" />
        <div>
          <p className="font-medium text-red-900">Error</p>
          <p className="text-sm text-red-800">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <button
        onClick={onApply}
        disabled={isPainting || isPainted}
        className={`w-full py-3 px-4 rounded-lg font-medium flex items-center justify-center gap-2 transition-all ${
          isPainted
            ? 'bg-green-100 text-green-700 cursor-default'
            : isPainting
            ? 'bg-primary/50 text-white cursor-wait'
            : 'bg-primary text-white hover:bg-primary/90 active:bg-primary/80'
        }`}
      >
        {isPainting && <Loader2 className="w-4 h-4 animate-spin" />}
        {isPainted ? 'Color Applied ✓' : isPainting ? 'Applying Color...' : 'Apply Color to Object'}
      </button>

      {isPainted && (
        <button
          onClick={onDownload}
          className="w-full py-3 px-4 rounded-lg font-medium flex items-center justify-center gap-2 bg-green-600 text-white hover:bg-green-700 active:bg-green-800 transition-all"
        >
          <Download className="w-4 h-4" />
          Download Image
        </button>
      )}
    </div>
  );
}
