import { Loader2, AlertCircle } from 'lucide-react';
import { DetectedObject } from '@/lib/image-processing';

interface StepDetectProps {
  isDetecting: boolean;
  error?: string;
  onDetect: () => void;
  detected: boolean;
}

export function StepDetect({ isDetecting, error, onDetect, detected }: StepDetectProps) {
  if (error) {
    return (
      <div className="flex items-center gap-3 p-4 bg-red-50 border border-red-200 rounded-lg">
        <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0" />
        <div>
          <p className="font-medium text-red-900">Detection Error</p>
          <p className="text-sm text-red-800">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <button
      onClick={onDetect}
      disabled={isDetecting || detected}
      className={`w-full py-3 px-4 rounded-lg font-medium flex items-center justify-center gap-2 transition-all ${
        detected
          ? 'bg-green-100 text-green-700 cursor-default'
          : isDetecting
          ? 'bg-primary/50 text-white cursor-wait'
          : 'bg-primary text-white hover:bg-primary/90 active:bg-primary/80'
      }`}
    >
      {isDetecting && <Loader2 className="w-4 h-4 animate-spin" />}
      {detected ? 'Objects Detected ✓' : isDetecting ? 'Detecting Objects...' : 'Detect Objects'}
    </button>
  );
}
