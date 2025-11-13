# Smart Object Painter

An AI-powered web application that detects objects in images and allows you to recolor them with custom colors while preserving image quality and transparency.

## Features

- 🎨 **Object Detection**: Uses COCO-SSD (with Grounding DINO support) to detect objects in uploaded images
- 🖌️ **Smart Recoloring**: Paint detected objects with any color while preserving shading and texture
- 🎯 **Precise Selection**: Select individual objects from detected items
- 💾 **Export**: Save your recolored images
- 🔄 **Undo**: Undo the last painting operation

## Tech Stack

- **Frontend**: React + TypeScript + Vite
- **UI**: Tailwind CSS + Radix UI
- **AI/ML**: TensorFlow.js + COCO-SSD
- **Deployment**: Netlify

## Getting Started

### Prerequisites

- Node.js 18+ and npm/pnpm
- Git

### Installation

1. Clone the repository:
```bash
git clone <your-repo-url>
cd echo-field
```

2. Install dependencies:
```bash
npm install
# or
pnpm install
```

3. Start the development server:
```bash
npm run dev
# or
pnpm dev
```

4. Open your browser to `http://localhost:8080`

## Usage

1. **Upload Image**: Click to upload an image file
2. **Detect Objects**: Click "Detect Objects" to scan for objects using AI
3. **Select Object**: Choose an object from the detected list
4. **Choose Color**: Pick a color using the color picker
5. **Apply Color**: Click "Apply Color" to paint the selected object
6. **Save**: Download your recolored image

## Model Information

The app uses **COCO-SSD** for object detection by default. It can detect 80 different object classes from the COCO dataset.

**Grounding DINO** support is available but requires a TensorFlow.js converted model placed at `/models/grounding-dino/model.json`.

## Project Structure

```
echo-field/
├── client/          # React frontend application
├── server/          # Express backend server
├── shared/          # Shared utilities
├── netlify/         # Netlify serverless functions
└── public/          # Static assets
```

## Build

```bash
npm run build
```

## Deployment

The app is configured for Netlify deployment. Push to your repository and connect it to Netlify for automatic deployments.

## License

MIT

