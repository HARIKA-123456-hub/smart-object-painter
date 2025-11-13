import { Upload } from 'lucide-react';
import { useRef } from 'react';

interface StepUploadProps {
  onImageUpload: (file: File) => void;
  imagePreview?: string;
}

export function StepUpload({ onImageUpload, imagePreview }: StepUploadProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      console.log('File selected:', file.name);
      onImageUpload(file);
      // Clear the input value to allow re-selecting the same file
      e.target.value = '';
    } else {
      console.log('No file selected or file removed');
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.currentTarget.classList.add('border-primary', 'bg-blue-50');
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.currentTarget.classList.remove('border-primary', 'bg-blue-50');
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.currentTarget.classList.remove('border-primary', 'bg-blue-50');
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      onImageUpload(file);
    }
  };

  if (imagePreview) {
    return (
      <div className="space-y-4">
        <div className="relative w-full rounded-lg overflow-hidden border border-border shadow-sm bg-gray-50">
          <img
            src={imagePreview}
            alt="Uploaded"
            className="w-full h-auto max-h-96 object-contain"
            style={{ maxWidth: '100%', height: 'auto', display: 'block' }}
          />
        </div>
        <button
          onClick={() => fileInputRef.current?.click()}
          className="w-full py-2 px-4 text-sm font-medium text-primary hover:text-primary/80 transition-colors"
        >
          Change Image
        </button>
      </div>
    );
  }

  return (
    <div
      onClick={() => fileInputRef.current?.click()}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="border-2 border-dashed border-muted rounded-lg p-12 text-center cursor-pointer hover:border-primary hover:bg-blue-50 transition-all duration-200"
    >
      <div className="flex justify-center mb-4">
        <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center">
          <Upload className="w-8 h-8 text-primary" />
        </div>
      </div>
      <h3 className="text-lg font-semibold text-foreground mb-2">Upload Your Image</h3>
      <p className="text-muted-foreground mb-2">Click to select or drag and drop your image here</p>
      <p className="text-sm text-muted-foreground">PNG, JPG, WebP up to 10MB</p>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />
    </div>
  );
}
