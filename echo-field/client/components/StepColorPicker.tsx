interface StepColorPickerProps {
  selectedColor: string;
  onColorChange: (color: string) => void;
}

export function StepColorPicker({ selectedColor, onColorChange }: StepColorPickerProps) {
  const presetColors = [
    '#3B82F6', // Blue
    '#EF4444', // Red
    '#10B981', // Green
    '#F59E0B', // Amber
    '#8B5CF6', // Purple
    '#EC4899', // Pink
    '#F97316', // Orange
    '#06B6D4', // Cyan
    '#000000', // Black
    '#FFFFFF', // White
  ];

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <label htmlFor="color" className="block text-sm font-medium text-foreground">
          Choose a new color:
        </label>
        <div className="flex items-center gap-4">
          <input
            id="color"
            type="color"
            value={selectedColor}
            onChange={(e) => onColorChange(e.target.value)}
            className="w-20 h-20 rounded-lg cursor-pointer border-2 border-border hover:border-primary transition-colors"
          />
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">Selected Color</p>
            <input
              type="text"
              value={selectedColor.toUpperCase()}
              onChange={(e) => {
                const val = e.target.value;
                if (/^#[0-9A-F]{6}$/i.test(val)) {
                  onColorChange(val);
                }
              }}
              className="px-3 py-2 border border-border rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
              maxLength={7}
            />
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium text-foreground">Quick colors:</p>
        <div className="grid grid-cols-5 gap-2">
          {presetColors.map((color) => (
            <button
              key={color}
              onClick={() => onColorChange(color)}
              className={`w-full aspect-square rounded-lg border-2 transition-all ${
                selectedColor.toUpperCase() === color.toUpperCase()
                  ? 'border-foreground ring-2 ring-primary ring-offset-2'
                  : 'border-border hover:border-primary/50'
              }`}
              style={{ backgroundColor: color }}
              title={color}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
