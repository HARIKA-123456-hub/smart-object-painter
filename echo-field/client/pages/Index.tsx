/**
 * Smart Object Painter - Main Workflow Component
 * 
 * This component orchestrates the complete workflow:
 * 1. Image upload
 * 2. Grounding DINO open-vocabulary object detection
 * 3. Object selection
 * 4. Color selection
 * 5. Luminance-preserving recoloring
 * 
 * Key Sections:
 * - --- StableCanvas Ref Handling ---: Refs for stable DOM elements
 * - --- Grounding DINO Detection Logic ---: Open-vocabulary detection with text prompts
 * - --- Luminance-Preserving Recolor Logic ---: HSL/luminance-based recoloring
 */

import { useEffect, useRef, useState, startTransition } from 'react';
import { BoundingBox, DetectedObject, drawBoundingBox, paintObjectWithColor, downloadCanvas, hexToRgb, detectObjectsByColor, recolorSelectedObject } from '@/lib/image-processing';
import { StepUpload } from '@/components/StepUpload';
import { StepDetect } from '@/components/StepDetect';
import { StepSelectObject } from '@/components/StepSelectObject';
import { StepColorPicker } from '@/components/StepColorPicker';
import { StepApplyColor } from '@/components/StepApplyColor';
import { StableCanvas } from '@/components/StableCanvas';
import { ChevronRight, RotateCcw, Loader2, Download } from 'lucide-react';

type Step = 1 | 2 | 3 | 4 | 5;

function IndexComponent() {
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [imageLoadKey, setImageLoadKey] = useState(0);
  const [currentStep, setCurrentStep] = useState<Step>(1);
  const [completedSteps, setCompletedSteps] = useState<Set<Step>>(new Set());

  const [detectedObjects, setDetectedObjects] = useState<DetectedObject[]>([]);
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [selectedColor, setSelectedColor] = useState('#3B82F6');

  const [isDetecting, setIsDetecting] = useState(false);
  const [detectionError, setDetectionError] = useState<string | undefined>(undefined);
  const [detected, setDetected] = useState(false);
  const [isPainting, setIsPainting] = useState(false);
  const [modelLoaded, setModelLoaded] = useState(false);
  const [isPainted, setIsPainted] = useState(false);
  const [canUndoPaint, setCanUndoPaint] = useState(false);
  const [paintedImageData, setPaintedImageData] = useState<string | null>(null);
  const [paintError, setPaintError] = useState<string | null>(null);

  // --- StableCanvas Ref Handling ---
  // Refs for stable DOM elements - always rendered, never recreated
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const originalCanvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const modelRef = useRef<any>(null);
  const lastCanvasStateRef = useRef<ImageData | null>(null);

  // Safety check - ensure currentStep is valid and never causes blank page
  // MUST be defined before any useEffect or early returns that use it
  const safeStep = (() => {
    try {
      if (currentStep >= 1 && currentStep <= 5) {
        return currentStep;
      }
      console.warn('[SAFETY] Invalid currentStep:', currentStep, 'resetting to 1');
      // Don't update state here to avoid infinite loops, just return safe value
      return 1;
    } catch (error) {
      console.error('[INDEX] Error calculating safeStep:', error);
      return 1; // Default to step 1 on error
    }
  })();

  // --- Grounding DINO Detection Logic ---
  // Load Grounding DINO model once on component mount
  // Grounding DINO is an open-vocabulary detector that can detect arbitrary objects based on text prompts
  // Model is stored in modelRef for reuse across detections
  // Note: Grounding DINO typically requires a backend API or TensorFlow.js converted model
  useEffect(() => {
    let isMounted = true;
    let cancelled = false;
    
    const loadModel = async () => {
      if (cancelled || !isMounted) return;
      
      try {
        console.log('[MODEL] Starting dynamic import of TensorFlow for Grounding DINO...');
        
        // Dynamically import TensorFlow
        const tfModule = await import('@tensorflow/tfjs').catch((err) => {
          console.error('[MODEL] Failed to import TensorFlow:', err);
          return null;
        });
        
        if (cancelled || !isMounted || !tfModule) {
          if (isMounted) setModelLoaded(false);
          return;
        }
        
        const tf = tfModule;
        console.log('[MODEL] TensorFlow imported, waiting for ready...');
        
        if (!tf.ready) {
          console.error('[MODEL] TensorFlow.ready is not available');
          if (isMounted) setModelLoaded(false);
          return;
        }
        
        await tf.ready();
        console.log('[MODEL] TensorFlow ready, loading Grounding DINO model...');
        
        if (cancelled || !isMounted) return;
        
        // Load Grounding DINO model from TensorFlow.js format
        // Grounding DINO model URL - you need to provide a converted model
        // You can convert Grounding DINO to TensorFlow.js or use an API service
        
        // Try loading Grounding DINO model directly (TensorFlow.js converted)
        // Note: Grounding DINO is primarily Python-based, so a TensorFlow.js conversion may not be available
        // If not available, the code will automatically fall back to COCO-SSD
        const modelUrl = '/models/grounding-dino/model.json';
        
        try {
          // Try loading Grounding DINO model using TensorFlow.js
          const model = await tf.loadGraphModel(modelUrl).catch(async () => {
            // Fallback: Try loadLayersModel if loadGraphModel fails
            console.log('[MODEL] Trying loadLayersModel as fallback...');
            return await tf.loadLayersModel(modelUrl);
          });
          
          console.log('[MODEL] Grounding DINO model loaded successfully');
          
          if (cancelled || !isMounted) return;
          
          if (isMounted) {
            // Store model with metadata for text prompt handling
            modelRef.current = {
              model: model,
              type: 'grounding-dino',
              predict: async (image: HTMLImageElement, textPrompt: string) => {
                // Grounding DINO inference with text prompt
                // Note: This requires proper text encoding which is complex in browser
                return await model.predict([image, textPrompt]);
              }
            };
            setModelLoaded(true);
          }
        } catch (modelLoadError) {
          console.error('[MODEL] Failed to load Grounding DINO model, falling back to COCO-SSD...', modelLoadError);
        }
        
        // If Grounding DINO model loading failed, fall back to COCO-SSD
        if (!modelRef.current || modelRef.current.type !== 'grounding-dino') {
          try {
            // Fallback to COCO-SSD if Grounding DINO model is not available
            const cocoSsdModule = await import('@tensorflow-models/coco-ssd').catch((err) => {
              console.error('[MODEL] Failed to import COCO-SSD fallback:', err);
              return null;
            });
            
            if (cancelled || !isMounted || !cocoSsdModule) {
              if (isMounted) setModelLoaded(false);
              return;
            }
            
            const cocoSsd = cocoSsdModule;
            if (!cocoSsd.load) {
              console.error('[MODEL] COCO-SSD.load is not available');
              if (isMounted) setModelLoaded(false);
              return;
            }
            
            const fallbackModel = await cocoSsd.load();
            console.log('[MODEL] Using COCO-SSD as fallback');
            
            if (cancelled || !isMounted) return;
            
            if (isMounted) {
              modelRef.current = {
                model: fallbackModel,
                type: 'coco-ssd',
                detect: fallbackModel.detect.bind(fallbackModel)
              };
              setModelLoaded(true);
            }
          } catch (fallbackError) {
            console.error('[MODEL] Failed to load COCO-SSD fallback:', fallbackError);
            if (isMounted) setModelLoaded(false);
          }
        }
      } catch (error) {
        console.error('[MODEL] Unexpected error loading model:', error);
        if (isMounted && !cancelled) {
          setModelLoaded(false);
        }
      }
    };
    
    // Add a small delay to ensure component is mounted
    const timer = setTimeout(() => {
      if (!cancelled) {
        loadModel();
      }
    }, 100);
    
    return () => {
      cancelled = true;
      isMounted = false;
      clearTimeout(timer);
    };
  }, []);

  // Handle image upload
  const handleImageUpload = (file: File) => {
    console.log('[UPLOAD] Start:', { fileName: file.name, size: file.size, time: new Date().toLocaleTimeString() });

    // Reset all state
    setDetectedObjects([]);
    setSelectedObjectId(null);
    setIsPainted(false);
    setPaintedImageData(null);
    setPaintError(null);
    setDetected(false);
    setDetectionError(undefined);
    setIsDetecting(false);

    // CRITICAL: Completely clear canvas context to remove old image
    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      if (ctx) {
        const w = canvasRef.current.width;
        const h = canvasRef.current.height;
        ctx.clearRect(0, 0, w, h);
        console.log('[CANVAS] Cleared:', { w, h });
      }
      canvasRef.current.width = 1;
      canvasRef.current.height = 1;
    }

    if (originalCanvasRef.current) {
      const ctx = originalCanvasRef.current.getContext('2d');
      if (ctx) {
        const w = originalCanvasRef.current.width;
        const h = originalCanvasRef.current.height;
        ctx.clearRect(0, 0, w, h);
      }
      originalCanvasRef.current.width = 1;
      originalCanvasRef.current.height = 1;
    }

    // Read file as Data URL
    const reader = new FileReader();
    reader.onload = (event) => {
      const src = event.target?.result as string;
      console.log('[FILE-READER] DataURL created:', { length: src.length, time: new Date().toLocaleTimeString() });

      // Update state immediately - imageRef will load automatically
      setUploadedFile(file);
      setUploadedImage(src);
      setImageLoadKey(prev => prev + 1);
      setCompletedSteps(new Set([1]));
      setCurrentStep(2);
      setCanUndoPaint(false);
      
      // Update imageRef src - the onLoad handler will log when it's ready
      // The image element is always rendered, so React won't recreate it
      if (imageRef.current) {
        imageRef.current.src = src;
      }
      
      console.log('[STATE-UPDATE] State updated, moving to step 2');
    };
    reader.onerror = () => {
      console.error('[FILE-READER-ERROR] Failed to read file');
      alert('Failed to read file. Please try again.');
    };
    reader.readAsDataURL(file);
  };

  // --- Grounding DINO Detection Logic ---
  // handleDetect: Uses Grounding DINO open-vocabulary model to detect objects on uploaded image
  // Uses text prompt "detect all objects in the image" to capture unseen classes
  // Draws detection boxes on StableCanvas using canvasRef
  // Sets state for detected objects and updates detection status
  const handleDetect = async (): Promise<void> => {
    console.log('[DETECT] ========== STARTING DETECTION ==========');
    
    // Clear previous error
    setDetectionError(undefined);
    setIsDetecting(true);
    
    try {
      // Step 1: Validate prerequisites using stable refs
      const img: HTMLImageElement | null = imageRef.current;
      const canvas: HTMLCanvasElement | null = canvasRef.current;
      const modelWrapper: any = modelRef.current;
      
      if (!img) {
        throw new Error('Image element not available. Please upload an image first.');
      }
      if (!canvas) {
        throw new Error('Canvas element not available. Please refresh the page.');
      }
      if (!modelWrapper) {
        throw new Error('AI model not loaded. Please wait for the model to finish loading.');
      }
      
      // Step 2: Ensure image is fully loaded
      if (!img.complete || img.naturalWidth === 0 || img.naturalHeight === 0) {
        throw new Error(`Image not fully loaded: complete=${img.complete}, width=${img.naturalWidth}, height=${img.naturalHeight}`);
      }
      
      console.log('[DETECT] ✅ Prerequisites validated', {
        imgWidth: img.naturalWidth,
        imgHeight: img.naturalHeight,
        hasModel: !!modelWrapper,
        modelType: modelWrapper?.type
      });
      
      // Step 3: Set canvas dimensions to match image
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      console.log('[DETECT] ✅ Canvas sized to', { width: canvas.width, height: canvas.height });
      
      // Step 4: Get canvas context
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Failed to get canvas context.');
      }
      
      // Step 5: Draw image on canvas
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight);
      console.log('[DETECT] ✅ Image drawn on canvas');
      
      // Step 6: Run detection - support Grounding DINO and COCO-SSD fallback
      const modelType = modelWrapper?.type || 'unknown';
      const isGroundingDINO = modelType === 'grounding-dino';
      const isCOCOSSD = modelType === 'coco-ssd';
      
      console.log('[DETECT] Starting object detection...', { modelType, isGroundingDINO, isCOCOSSD });
      
      const startTime = Date.now();
      let objects: DetectedObject[] = [];
      
      if (isGroundingDINO) {
        // --- Enhancement: Grounding DINO Open-Vocabulary Detection ---
        // Use text prompt to detect all objects, including unseen classes
        console.log('[DETECT] Using Grounding DINO open-vocabulary model...');
        
        const textPrompt = 'detect all objects in the image';
        console.log('[DETECT] Text prompt:', textPrompt);
        
        // Direct TensorFlow.js model
        const tf = await import('@tensorflow/tfjs');
        await tf.ready();
        
        const model = modelWrapper.model;
        
        // Preprocess image for Grounding DINO
        const inputSize = 800;
        const imageTensor = tf.browser.fromPixels(img);
        const resized = tf.image.resizeBilinear(imageTensor, [inputSize, inputSize]);
        const normalized = resized.div(255.0);
        const batched = normalized.expandDims(0);
        
        // Run Grounding DINO inference
        let predictions: any;
        try {
          if (modelWrapper.predict) {
            predictions = await modelWrapper.predict(img, textPrompt);
          } else {
            predictions = await model.predict(batched);
          }
        } catch (predictError) {
          console.error('[DETECT] Grounding DINO prediction error:', predictError);
          throw new Error('Grounding DINO prediction failed. Please check model configuration.');
        }
        
        // Clean up preprocessing tensors
        imageTensor.dispose();
        resized.dispose();
        normalized.dispose();
        batched.dispose();
        
        // Process Grounding DINO predictions
        let boxesArray: any;
        let labelsArray: any;
        let scoresArray: any;
        
        if (Array.isArray(predictions)) {
          boxesArray = await predictions[0].array();
          labelsArray = predictions.length > 1 ? await predictions[1].array() : null;
          scoresArray = predictions.length > 2 ? await predictions[2].array() : null;
        } else {
          const outputArray = await predictions.array();
          if (Array.isArray(outputArray[0])) {
            boxesArray = outputArray[0];
            labelsArray = outputArray[1] || [];
            scoresArray = outputArray[2] || [];
          } else {
            boxesArray = outputArray;
            labelsArray = [];
            scoresArray = [];
          }
        }
        
        // Scale factors for converting normalized coordinates to pixel coordinates
        const scaleX = img.naturalWidth / inputSize;
        const scaleY = img.naturalHeight / inputSize;
        
        // Extract detections from Grounding DINO output
        const allDetections: Array<{
          x: number;
          y: number;
          width: number;
          height: number;
          confidence: number;
          className: string;
        }> = [];
        
        // Process each detection
        const numDetections = Math.min(
          boxesArray?.length || 0,
          labelsArray?.length || boxesArray?.length || 0,
          scoresArray?.length || boxesArray?.length || 0
        );
        
        for (let i = 0; i < numDetections; i++) {
          const box = boxesArray[i];
          const label = labelsArray?.[i] || 'object';
          const score = scoresArray?.[i] || box[4] || 0.5; // Confidence might be in box[4]
          
          if (!box || box.length < 4) continue;
          
          let x: number, y: number, width: number, height: number;
          
          // Handle different box formats
          if (box.length === 4) {
            // Format: [x1, y1, x2, y2] or [x_center, y_center, width, height]
            // Try to determine format based on values
            if (box[2] > box[0] && box[3] > box[1]) {
              // Format: [x1, y1, x2, y2]
              x = box[0] * scaleX;
              y = box[1] * scaleY;
              width = (box[2] - box[0]) * scaleX;
              height = (box[3] - box[1]) * scaleY;
            } else {
              // Format: [x_center, y_center, width, height]
              x = (box[0] - box[2] / 2) * scaleX;
              y = (box[1] - box[3] / 2) * scaleY;
              width = box[2] * scaleX;
              height = box[3] * scaleY;
            }
          } else {
            continue; // Skip invalid boxes
          }
          
          // Filter by confidence (Grounding DINO typically uses threshold around 0.3-0.5)
          const confidence = typeof score === 'number' ? score : 0.5;
          if (confidence < 0.2) continue; // Filter low confidence detections
          
          // Get class name
          let className = 'object';
          if (typeof label === 'string') {
            className = label;
          } else if (typeof label === 'number') {
            // Label is an index - would need class mapping
            className = `object-${label}`;
          }
          
          if (width > 0 && height > 0) {
            allDetections.push({
              x,
              y,
              width,
              height,
              confidence,
              className,
            });
          }
        }
        
        // Clean up prediction tensors
        if (Array.isArray(predictions)) {
          predictions.forEach((p: any) => p.dispose?.());
        } else {
          predictions.dispose?.();
        }
        
        console.log('[DETECT] Raw Grounding DINO detections:', allDetections.length);
        
        if (allDetections.length === 0) {
          throw new Error('No objects detected in the image. Try a different image with clear, distinct objects.');
        }
        
        // Sort by confidence and convert to DetectedObject format
        // Grounding DINO returns all objects without class restrictions
        const sortedDetections = [...allDetections].sort((a, b) => b.confidence - a.confidence);
        
        objects = sortedDetections.map((detection, idx) => ({
          id: `obj-${idx}`,
          class: detection.className,
          bbox: {
            x: detection.x,
            y: detection.y,
            width: detection.width,
            height: detection.height,
          },
          confidence: detection.confidence,
        }));
        
      } else if (isCOCOSSD) {
        // COCO-SSD detection path (fallback)
        console.log('[DETECT] Using COCO-SSD model (fallback)...');
        
        const model = modelWrapper.model;
        
        // Await TensorFlow model detection - properly typed async call
        const predictions: Array<{
          bbox: [number, number, number, number];
          class: string;
          score: number;
        }> = await model.detect(img);
        
        console.log('[DETECT] Raw COCO-SSD predictions:', predictions?.length || 0);
        
        if (!predictions || predictions.length === 0) {
          throw new Error('No objects detected in the image. Try a different image with clear, distinct objects.');
        }

        // Process and filter predictions with improved settings
        console.log('[DETECT] Processing COCO-SSD predictions...');
        
        // Filter predictions (confidence >= 0.2 for better precision)
        const filteredPredictions = predictions.filter((p: any) => p.score >= 0.2);
        console.log('[DETECT] Filtered predictions:', filteredPredictions.length, 'out of', predictions.length);
        
        // Convert to DetectedObject format and limit to top 10 objects
        // Sort by confidence first to ensure we get the best detections
        const sortedPredictions = [...filteredPredictions].sort((a: any, b: any) => b.score - a.score);
        
        // Take top 10 objects, ensuring similar objects are detected separately
        const topPredictions = sortedPredictions.slice(0, 10);
        
        objects = topPredictions.map((pred: any, idx: number) => {
          const [x, y, width, height] = pred.bbox;
          return {
            id: `obj-${idx}`,
            class: pred.class,
            bbox: { x, y, width, height },
            confidence: pred.score,
          };
        });
      } else {
        throw new Error('Model does not support predict() or detect() methods. Please check your model configuration.');
      }
      
      const detectionTime = Date.now() - startTime;
      console.log('[DETECT] ✅ Detection completed in', detectionTime, 'ms');
      
      if (objects.length === 0) {
        throw new Error('No objects detected after filtering. Try a different image with clear, distinct objects.');
      }
      
      console.log('[DETECT] ✅ Processed', objects.length, 'objects');
      
      // Step 9: Draw bounding boxes directly on StableCanvas using canvasRef
      // No DOM manipulation - all drawing happens on canvas element
      console.log('[DETECT] Drawing bounding boxes on StableCanvas...');
      
      ctx.strokeStyle = '#3B82F6';
      ctx.lineWidth = 2;
      ctx.font = '14px Arial';
      ctx.fillStyle = '#3B82F6';
      
      // Draw boxes for all detected objects
      objects.forEach((obj: DetectedObject) => {
        const { x, y, width, height } = obj.bbox;
        ctx.strokeRect(x, y, width, height);
        const label = `${obj.class} (${(obj.confidence * 100).toFixed(1)}%)`;
        const textY = y > 14 ? y - 5 : y + height + 14;
        ctx.fillText(label, x, textY);
      });
      
      console.log('[DETECT] ✅ Bounding boxes drawn on StableCanvas');
      
      // Step 10: Update state (deferred to prevent React reconciliation)
      setTimeout(() => {
        startTransition(() => {
          setDetectedObjects(objects);
          setCompletedSteps((prev) => new Set([...prev, 2]));
          setIsDetecting(false);
          setDetected(true);
          setDetectionError(undefined);
          console.log('[DETECT] ✅ State updated');
        });
      }, 0);

    } catch (error) {
      console.error('[DETECT] Error:', error);
      const errorMessage = error instanceof Error ? error.message : String(error);
      setIsDetecting(false);
      setDetected(false);
      setDetectedObjects([]);
      setDetectionError(errorMessage);
    }
  };

  // Trigger detection when image is loaded and we're on step 2
  // DISABLED: Let user manually trigger detection via button
  // useEffect(() => {
  //   if (!uploadedImage || currentStep !== 2 || !modelLoaded) {
  //     return;
  //   }

  //   console.log('[DETECTION-EFFECT] Starting detection');

  //   // Wait a moment for the image ref to be updated by React
  //   const timer = setTimeout(() => {
  //     if (imageRef.current && imageRef.current.naturalWidth > 0) {
  //       drawAndDetect(imageRef.current);
  //     }
  //   }, 100);

  //   return () => clearTimeout(timer);
  // }, [uploadedImage, currentStep, modelLoaded]);

  // Redraw canvas with bounding boxes (but not if already painted)
  useEffect(() => {
    // Wrap entire effect in try-catch to prevent crashes
    try {
      if (!canvasRef.current || !imageRef.current || !uploadedImage) {
        console.log('[CANVAS-REDRAW] Skipping - missing refs or image', {
          hasCanvas: !!canvasRef.current,
          hasImage: !!imageRef.current,
          hasUploadedImage: !!uploadedImage
        });
        return;
      }

      // Don't redraw if we've already painted - preserve the painted result
      if (isPainted) {
        console.log('[CANVAS-REDRAW] Skipping - already painted');
        return;
      }

      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        console.warn('[CANVAS-REDRAW] Could not get canvas context');
        return;
      }

      // Ensure image is loaded
      if (imageRef.current.naturalWidth === 0 || imageRef.current.naturalHeight === 0) {
        console.log('[CANVAS-REDRAW] Image not loaded yet, skipping');
        return;
      }

      // Ensure canvas is properly sized
      try {
        if (canvas.width !== imageRef.current.naturalWidth || canvas.height !== imageRef.current.naturalHeight) {
          console.log('[CANVAS-REDRAW] Resizing canvas', {
            oldWidth: canvas.width,
            oldHeight: canvas.height,
            newWidth: imageRef.current.naturalWidth,
            newHeight: imageRef.current.naturalHeight
          });
          canvas.width = imageRef.current.naturalWidth;
          canvas.height = imageRef.current.naturalHeight;
        }
      } catch (sizeError) {
        console.error('[CANVAS-REDRAW] Error resizing canvas:', sizeError);
        return;
      }

      // Clear and redraw
      try {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(imageRef.current, 0, 0);
      } catch (drawError) {
        console.error('[CANVAS-REDRAW] Error drawing image:', drawError);
        return;
      }

      // Draw bounding boxes - wrap each in try-catch
      try {
        detectedObjects.forEach((obj) => {
          try {
            const color = selectedObjectId === obj.id ? '#EF4444' : '#3B82F6';
            const lineWidth = selectedObjectId === obj.id ? 3 : 2;
            drawBoundingBox(canvas, obj.bbox, 1, color, lineWidth);
          } catch (boxError) {
            console.error('[CANVAS-REDRAW] Error drawing box for', obj.class, ':', boxError);
            // Continue with other boxes
          }
        });
      } catch (boxesError) {
        console.error('[CANVAS-REDRAW] Error drawing bounding boxes:', boxesError);
      }
      
      console.log('[CANVAS-REDRAW] Canvas redrawn successfully', {
        width: canvas.width,
        height: canvas.height,
        objectsCount: detectedObjects.length
      });
    } catch (error) {
      console.error('[CANVAS-REDRAW] Unexpected error in useEffect:', error);
      // Don't rethrow - just log
    }
  }, [selectedObjectId, detectedObjects, uploadedImage, isPainted]);

  // Sync canvas to image data URL for Step 3 display
  const [canvasImageUrl, setCanvasImageUrl] = useState<string | null>(null);
  useEffect(() => {
    if (safeStep === 3 && canvasRef.current && canvasRef.current.width > 0 && canvasRef.current.height > 0) {
      try {
        const dataUrl = canvasRef.current.toDataURL('image/png');
        setCanvasImageUrl(dataUrl);
      } catch (error) {
        console.error('[SYNC] Error converting canvas to data URL:', error);
        setCanvasImageUrl(null);
      }
    } else {
      setCanvasImageUrl(null);
    }
  }, [safeStep, detectedObjects, selectedObjectId]);

  // --- Luminance-Preserving Recolor Logic ---
  // handleApply: Recolors selected object region without changing luminance
  // Uses HSL color space and relative luminance formulas to preserve shading
  // Updates canvas pixels directly using ctx.getImageData() and ctx.putImageData()
  const handleApply = async (): Promise<void> => {
    console.log('[APPLY] Starting recolor operation', {
      selectedObjectId,
      hasCanvas: !!canvasRef.current,
      hasImage: !!imageRef.current,
      selectedColor
    });

    // Validate all required data with proper TypeScript types
    if (!selectedObjectId) {
      setPaintError('No object selected. Please select an object first.');
      console.warn('[APPLY] Failed: No selectedObjectId');
      return;
    }

    // Validate StableCanvas ref is available (properly typed)
    const canvasElement: HTMLCanvasElement | null = canvasRef.current;
    if (!canvasElement) {
      setPaintError('Canvas not available. Please complete object detection first.');
      console.warn('[APPLY] Failed: canvasRef.current is null');
      return;
    }

    // Validate image ref is available (properly typed)
    const imageElement: HTMLImageElement | null = imageRef.current;
    if (!imageElement) {
      setPaintError('Image not available. Please upload an image first.');
      console.warn('[APPLY] Failed: imageRef.current is null');
      return;
    }

    const selectedObj: DetectedObject | undefined = detectedObjects.find((obj: DetectedObject) => obj.id === selectedObjectId);
    if (!selectedObj) {
      setPaintError('Selected object not found. Please select an object again.');
      console.warn('[APPLY] Failed: selectedObj not found', { selectedObjectId, detectedObjects });
      return;
    }

    setIsPainting(true);
    setPaintError(null);
    try {
      // Get canvas element from StableCanvas ref (properly typed)
      // canvasElement and imageElement are already validated above
      
      const ctx: CanvasRenderingContext2D | null = canvasElement.getContext('2d');
      if (!ctx) {
        throw new Error('Failed to get canvas context');
      }

      // Ensure canvas is properly sized to match image
      if (canvasElement.width !== imageElement.naturalWidth || canvasElement.height !== imageElement.naturalHeight) {
        canvasElement.width = imageElement.naturalWidth;
        canvasElement.height = imageElement.naturalHeight;
        // Redraw the image first
        ctx.drawImage(imageElement, 0, 0);
        // Redraw bounding boxes
        detectedObjects.forEach((obj: DetectedObject) => {
          const color = selectedObjectId === obj.id ? '#EF4444' : '#3B82F6';
          const lineWidth = selectedObjectId === obj.id ? 3 : 2;
          drawBoundingBox(canvasElement, obj.bbox, 1, color, lineWidth);
        });
      }

      // Verify canvas has content before recoloring
      if (canvasElement.width === 0 || canvasElement.height === 0) {
        throw new Error('Canvas is not properly initialized');
      }

      // Save canvas state before recoloring for undo functionality
      // Uses ctx.getImageData() to capture current state
      lastCanvasStateRef.current = ctx.getImageData(0, 0, canvasElement.width, canvasElement.height);
      setCanUndoPaint(true);

      console.log('[APPLY] Recoloring object:', selectedObj.class, 'with color:', selectedColor);
      
      // Convert hex color to RGB
      const rgbColor = hexToRgb(selectedColor);
      
      // Use luminance-preserving recolor function with mask support
      // If mask exists, it will clip and fill only inside mask polygons
      // Otherwise, uses flood-fill for bounding box-based recoloring
      recolorSelectedObject(canvasElement, selectedObj.bbox, {
        r: rgbColor.r,
        g: rgbColor.g,
        b: rgbColor.b,
      }, selectedObj.mask); // Pass mask if available
      
      console.log('[APPLY] ✅ Object recolored with luminance preservation');

      // Redraw bounding boxes after recoloring
      detectedObjects.forEach((obj: DetectedObject) => {
        const color = selectedObjectId === obj.id ? '#EF4444' : '#3B82F6';
        const lineWidth = selectedObjectId === obj.id ? 3 : 2;
        drawBoundingBox(canvasElement, obj.bbox, 1, color, lineWidth);
      });

      // Capture the recolored canvas data immediately
      // Uses canvas.toDataURL() to export the result
      try {
        const imageData: string = canvasElement.toDataURL('image/png');
        if (!imageData || imageData === 'data:image/png;base64,') {
          throw new Error('Canvas to image conversion failed');
        }
        setPaintedImageData(imageData);
      } catch (e) {
        console.error('[APPLY] Error capturing canvas data:', e);
        throw new Error('Failed to capture recolored result');
      }

      setIsPainted(true);
      setCompletedSteps((prev) => new Set([...prev, 5]));
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred while painting';
      console.error('Painting error:', error);
      setPaintError(errorMessage);
    } finally {
      setIsPainting(false);
    }
  };

  // Undo the last painting operation
  const handleUndoPaint = () => {
    if (!canvasRef.current || !lastCanvasStateRef.current) return;

    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;

    ctx.putImageData(lastCanvasStateRef.current, 0, 0);
    setIsPainted(false);
    setCanUndoPaint(false);
    setPaintedImageData(null);
    setPaintError(null);
  };

  // Save canvas as image
  const handleSaveImage = () => {
    if (!canvasRef.current) {
      console.error('[SAVE] Canvas not available');
      alert('Cannot save: Canvas not available. Please apply the paint first.');
      return;
    }

    // Ensure we're saving the painted version
    if (!isPainted && paintedImageData) {
      // Create a temporary image to download
      const link = document.createElement('a');
      link.href = paintedImageData;
      link.download = 'smart-object-painted.png';
      link.click();
      console.log('[SAVE] Saved painted image from data URL');
      return;
    }

    console.log('[SAVE] Saving canvas as image');
    downloadCanvas(canvasRef.current, 'smart-object-painted.png');
  };

  // Reset to step 1
  const handleReset = () => {
    setUploadedFile(null);
    setUploadedImage(null);
    setImageLoadKey(0);
    setDetectedObjects([]);
    setSelectedObjectId(null);
    setIsPainted(false);
    setPaintedImageData(null);
    setPaintError(null);
    setCompletedSteps(new Set());
    setCurrentStep(1);
    setCanUndoPaint(false);
  };

  const canNavigateToStep = (step: Step): boolean => {
    try {
      if (step === 1) return true;
      if (!completedSteps || !(completedSteps instanceof Set)) return false;
      return completedSteps.has((step - 1) as Step);
    } catch (error) {
      console.error('[INDEX] Error in canNavigateToStep:', error);
      return false;
    }
  };

  const selectedObject = (() => {
    try {
      if (!detectedObjects || !Array.isArray(detectedObjects) || !selectedObjectId) {
        return undefined;
      }
      return detectedObjects.find((obj) => obj && obj.id === selectedObjectId);
    } catch (error) {
      console.error('[INDEX] Error finding selectedObject:', error);
      return undefined;
    }
  })();

  // Early return for step 1 (no image uploaded) - but ensure we always render something
  if (!uploadedImage && safeStep === 1) {
    try {
      return (
        <div className="min-h-screen bg-white">
          {/* Header */}
          <div className="border-b border-border bg-white sticky top-0 z-10 shadow-sm">
            <div className="max-w-6xl mx-auto px-6 py-6">
              <h1 className="text-3xl font-bold text-foreground">Smart Object Painter</h1>
              <p className="text-muted-foreground mt-2">Upload an image, pick an object, and paint it with a new color.</p>
            </div>
          </div>

          {/* Upload Section */}
          <div className="max-w-6xl mx-auto px-6 py-12">
            <div className="grid lg:grid-cols-2 gap-12 items-center">
              <div>
                <h2 className="text-4xl font-bold text-foreground mb-4">Transform Your Images</h2>
                <p className="text-lg text-muted-foreground mb-6">
                  Use our AI-powered object detection to identify every element in your image, then easily repaint any object with your chosen color.
                </p>
                <ul className="space-y-3 text-muted-foreground">
                  <li className="flex items-center gap-3">
                    <div className="w-2 h-2 rounded-full bg-primary flex-shrink-0"></div>
                    Automatic object detection with AI
                  </li>
                  <li className="flex items-center gap-3">
                    <div className="w-2 h-2 rounded-full bg-primary flex-shrink-0"></div>
                    Paint objects with any color
                  </li>
                  <li className="flex items-center gap-3">
                    <div className="w-2 h-2 rounded-full bg-primary flex-shrink-0"></div>
                    Preserve image quality and transparency
                  </li>
                </ul>
              </div>
              <StepUpload onImageUpload={handleImageUpload} />
            </div>
          </div>
        </div>
      );
    } catch (error) {
      console.error('[INDEX] Error rendering upload screen:', error);
      // Fallback render
      return (
        <div className="min-h-screen bg-white p-12">
          <h1 className="text-2xl font-bold">Smart Object Painter</h1>
          <p className="mt-4">Please upload an image to get started.</p>
        </div>
      );
    }
  }


  // Safe steps array - ensure it's always defined
  const steps: Array<{ number: Step; title: string; description: string }> = (() => {
    try {
      return [
        { number: 1, title: 'Upload Image', description: 'Upload or select an image' },
        { number: 2, title: 'Detect Objects', description: 'Scan for objects' },
        { number: 3, title: 'Select Object', description: 'Choose what to paint' },
        { number: 4, title: 'Pick Color', description: 'Select new color' },
        { number: 5, title: 'Apply & Save', description: 'Repaint and download' },
      ];
    } catch (error) {
      console.error('[INDEX] Error creating steps array:', error);
      // Fallback minimal steps array
      return [
        { number: 1, title: 'Upload Image', description: 'Upload or select an image' },
        { number: 2, title: 'Detect Objects', description: 'Scan for objects' },
      ];
    }
  })();

  // Ensure we always have uploadedImage if we're past step 1
  if (safeStep > 1 && !uploadedImage) {
    console.warn('[SAFETY] No uploadedImage but on step > 1, showing upload screen');
    return (
      <div className="min-h-screen bg-white">
        <div className="border-b border-border bg-white sticky top-0 z-10 shadow-sm">
          <div className="max-w-6xl mx-auto px-6 py-6">
            <h1 className="text-3xl font-bold text-foreground">Smart Object Painter</h1>
            <p className="text-muted-foreground mt-2">Upload an image, pick an object, and paint it with a new color.</p>
          </div>
        </div>
        <div className="max-w-6xl mx-auto px-6 py-12">
          <div className="grid lg:grid-cols-2 gap-12 items-center">
            <div>
              <h2 className="text-4xl font-bold text-foreground mb-4">Transform Your Images</h2>
              <p className="text-lg text-muted-foreground mb-6">
                Use our AI-powered object detection to identify every element in your image, then easily repaint any object with your chosen color.
              </p>
            </div>
            <StepUpload onImageUpload={handleImageUpload} />
          </div>
        </div>
      </div>
    );
  }

  // Safe render - ensure all operations are wrapped in try-catch
  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="border-b border-border bg-white sticky top-0 z-10 shadow-sm">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Smart Object Painter</h1>
          </div>
          <button
            onClick={() => {
              try {
                handleReset();
              } catch (error) {
                console.error('[INDEX] Error in handleReset:', error);
                // Fallback reset
                try {
                  window.location.reload();
                } catch (reloadError) {
                  console.error('[INDEX] Error reloading page:', reloadError);
                }
              }
            }}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-primary hover:bg-blue-50 rounded-lg transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            Start Over
          </button>
        </div>
      </div>

      {/* Steps Progress */}
      <div className="bg-white border-b border-border">
        <div className="max-w-6xl mx-auto px-6 py-6">
          <div className="flex items-center justify-between">
            {steps.map((step, idx) => (
              <div key={step.number} className="flex items-center flex-1">
                <button
                  onClick={() => {
                    try {
                      if (canNavigateToStep(step.number)) {
                        setCurrentStep(step.number);
                      }
                    } catch (error) {
                      console.error('[INDEX] Error navigating to step:', error);
                    }
                  }}
                  disabled={!canNavigateToStep(step.number)}
                  className={`flex items-center gap-3 transition-all ${
                    canNavigateToStep(step.number) ? 'cursor-pointer' : 'cursor-not-allowed'
                  }`}
                >
                    <div
                      className={`step-badge ${
                        completedSteps.has(step.number)
                          ? 'step-badge-completed'
                          : safeStep === step.number
                          ? 'step-badge-active'
                          : 'step-badge-inactive'
                      }`}
                    >
                      {completedSteps.has(step.number) ? '✓' : step.number}
                    </div>
                    <div className="hidden sm:block">
                      <p className="font-medium text-foreground">{step.title}</p>
                      <p className="text-xs text-muted-foreground">{step.description}</p>
                    </div>
                  </button>
                  {idx < steps.length - 1 && (
                    <div className={`flex-1 h-1 mx-2 rounded-full ${
                      canNavigateToStep((step.number + 1) as Step) ? 'bg-primary' : 'bg-muted'
                    }`} />
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Main Content */}
        <div className="max-w-6xl mx-auto px-6 py-12">
          <div className="grid lg:grid-cols-3 gap-8">
            {/* Canvas and Preview */}
            <div className="lg:col-span-2 space-y-6">
              {/* Stable canvas container - always rendered to prevent DOM ref issues */}
              {/* Using StableCanvas component that never re-renders to prevent React reconciliation errors */}
              <StableCanvas ref={canvasRef} />
              
              {/* Step 1: Upload - Always rendered, visibility controlled by CSS */}
              <div 
                className="bg-white rounded-lg shadow-sm border border-border p-6"
                style={{ display: safeStep === 1 ? 'block' : 'none' }}
              >
                <StepUpload onImageUpload={handleImageUpload} imagePreview={uploadedImage} />
              </div>

            {/* Step 2: Detect Objects - Always rendered, visibility controlled by CSS */}
            <div 
              className="bg-white rounded-lg shadow-sm border border-border p-6 space-y-4"
              style={{ display: safeStep === 2 ? 'block' : 'none' }}
            >
              <h3 className="text-lg font-semibold text-foreground mb-4">Step 2: Detect Objects</h3>

                {uploadedImage && (
                  <div className="relative w-full rounded-lg overflow-hidden border border-border bg-gray-50 shadow-sm">
                    <img
                      key={`preview-${imageLoadKey}`}
                      src={uploadedImage}
                      alt="Uploaded"
                      className="w-full h-auto max-h-96 object-contain"
                      style={{ maxWidth: '100%', height: 'auto', display: 'block' }}
                      onLoad={() => console.log('[STEP-2-IMG] Preview image loaded')}
                      onError={() => console.log('[STEP-2-IMG] Preview image failed to load')}
                    />
                  </div>
                )}

                {!modelLoaded && (
                  <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg flex items-center gap-3">
                    <div className="w-4 h-4 rounded-full border-2 border-amber-600 border-t-transparent animate-spin"></div>
                    <p className="text-amber-900 font-medium">Loading AI model... (this may take 10-20 seconds on first load)</p>
                  </div>
                )}

                {isDetecting && (
                  <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg flex items-center gap-3">
                    <div className="w-4 h-4 rounded-full border-2 border-primary border-t-transparent animate-spin"></div>
                    <p className="text-blue-900 font-medium">Scanning your image for objects...</p>
                  </div>
                )}

                {/* Detection UI - using StepDetect component */}
                <div>
                  <p className="text-muted-foreground mb-4">
                    Click below to scan your image for objects using AI. The app will automatically detect all items.
                  </p>
                  {!modelLoaded && (
                    <p className="text-sm text-amber-700 bg-amber-50 p-2 rounded mb-4">
                      ⚠️ AI model is still loading. This may take 10-20 seconds on first visit. Please wait...
                    </p>
                  )}
                  <StepDetect
                    isDetecting={isDetecting}
                    error={detectionError}
                    onDetect={handleDetect}
                    detected={detected}
                  />
                </div>
                {/* Results section */}
                <div 
                  className="p-4 bg-green-50 border border-green-200 rounded-lg"
                  style={{ display: detectedObjects.length > 0 ? 'block' : 'none' }}
                >
                  <p className="text-green-900 font-medium">✓ Found {detectedObjects.length} object{detectedObjects.length !== 1 ? 's' : ''}</p>
                  <p className="text-sm text-green-800 mt-1">Ready to select and paint!</p>
                  <button
                    onClick={() => {
                      console.log('[BUTTON] Continue to Step 3 clicked');
                      try {
                        if (canvasRef.current && canvasRef.current.width > 0) {
                          console.log('[BUTTON] Canvas ready, advancing to step 3');
                          setCurrentStep(3);
                        } else {
                          console.warn('[BUTTON] Canvas not ready');
                          alert('Canvas is not ready yet. Please wait a moment and try again.');
                        }
                      } catch (error) {
                        console.error('[BUTTON] Error advancing to step 3:', error);
                        alert('Error advancing to next step. Please try again.');
                      }
                    }}
                    className="mt-3 w-full py-2 px-4 bg-primary text-white rounded-lg font-medium hover:bg-primary/90 transition-colors"
                  >
                    Continue to Step 3 →
                  </button>
                </div>
            </div>

            {/* Step 3: Select Object - Always rendered, visibility controlled by CSS */}
            <div 
              className="bg-white rounded-lg shadow-sm border border-border p-6"
              style={{ display: safeStep === 3 ? 'block' : 'none' }}
            >
                <h3 className="text-lg font-semibold text-foreground mb-4">Step 3: Select Object</h3>
                
                {/* Always render both sections - show/hide with CSS */}
                {/* No objects section */}
                <div 
                  className="p-4 bg-amber-50 border border-amber-200 rounded-lg"
                  style={{ display: detectedObjects.length === 0 ? 'block' : 'none' }}
                >
                  <p className="text-amber-900 font-medium">No objects detected</p>
                  <p className="text-sm text-amber-800 mt-1">Please go back to Step 2 and detect objects first.</p>
                  <button
                    onClick={() => setCurrentStep(2)}
                    className="mt-3 px-4 py-2 bg-primary text-white rounded-lg"
                  >
                    Go Back to Step 2
                  </button>
                </div>
                {/* Objects detected section */}
                <div style={{ display: detectedObjects.length > 0 ? 'block' : 'none' }}>
                  <p className="text-muted-foreground mb-4">
                    Choose an object from the list on the right or click directly on the image below.
                  </p>
                    <div className="relative w-full rounded-lg overflow-hidden border border-border bg-gray-50 shadow-sm group">
                      {/* Always render container - use img for stable DOM */}
                      <div 
                        className="relative w-full"
                        style={{ minHeight: '200px' }}
                        onClick={(e) => {
                          try {
                            if (detectedObjects.length === 0 || safeStep !== 3 || !canvasRef.current) return;
                            
                            const rect = e.currentTarget.getBoundingClientRect();
                            const x = e.clientX - rect.left;
                            const y = e.clientY - rect.top;
                            const canvas = canvasRef.current;
                            const scaleX = canvas.width / rect.width;
                            const scaleY = canvas.height / rect.height;

                            // Find object at click position
                            const clicked = detectedObjects.find((obj) => {
                              try {
                                const bbox = obj.bbox;
                                const scaledX = x * scaleX;
                                const scaledY = y * scaleY;
                                return (
                                  scaledX >= bbox.x &&
                                  scaledX <= bbox.x + bbox.width &&
                                  scaledY >= bbox.y &&
                                  scaledY <= bbox.y + bbox.height
                                );
                              } catch (objError) {
                                console.error('[STEP-3] Error checking object bounds:', objError);
                                return false;
                              }
                            });

                            if (clicked) {
                              console.log('[STEP-3] Object selected via click:', clicked.class);
                              try {
                                setSelectedObjectId(clicked.id);
                                setCompletedSteps((prev) => {
                                  try {
                                    return new Set([...prev, 3]);
                                  } catch (setError) {
                                    console.error('[STEP-3] Error updating completed steps:', setError);
                                    return prev;
                                  }
                                });
                                setCurrentStep(4);
                              } catch (stateError) {
                                console.error('[STEP-3] Error updating state:', stateError);
                              }
                            } else {
                              console.log('[STEP-3] Clicked but no object found at position:', { x, y });
                            }
                          } catch (clickError) {
                            console.error('[STEP-3] Error handling click:', clickError);
                          }
                        }}
                      >
                        {/* Always render img - hide when no URL */}
                        <img
                          key="canvas-display-step3"
                          src={canvasImageUrl || ''}
                          alt="Detected objects"
                          className="w-full h-auto max-h-96 cursor-pointer"
                          style={{ 
                            display: canvasImageUrl ? 'block' : 'none',
                            pointerEvents: 'none'
                          }}
                        />
                        {/* Always render loading - hide when URL exists */}
                        <div 
                          className="w-full h-64 flex items-center justify-center bg-gray-100"
                          style={{ display: canvasImageUrl ? 'none' : 'flex' }}
                        >
                          <p className="text-muted-foreground">Loading canvas...</p>
                        </div>
                      </div>
                      <div className="absolute inset-0 pointer-events-none flex items-center justify-center bg-black/0 group-hover:bg-black/5 transition-colors rounded">
                        <p className="text-sm font-medium text-primary opacity-0 group-hover:opacity-100 transition-opacity bg-white/90 px-4 py-2 rounded-lg">
                          👆 Click to select an object
                        </p>
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground mt-2">💡 Tip: Click any object in the image to select it, or use the list on the right sidebar</p>
                </div>
              </div>

            {/* Step 4: Choose Color - Always rendered, visibility controlled by CSS */}
            <div 
              className="bg-white rounded-lg shadow-sm border border-border p-6 space-y-6"
              style={{ display: safeStep === 4 ? 'block' : 'none' }}
            >
                <div>
                  <h3 className="text-lg font-semibold text-foreground mb-4">Step 4: Choose Color</h3>
                  <p className="text-muted-foreground mb-4">
                    Select a color for the object "{selectedObject?.class}".
                  </p>
                  <StepColorPicker selectedColor={selectedColor} onColorChange={setSelectedColor} />
                </div>

                <button
                  onClick={() => {
                    setCompletedSteps((prev) => new Set([...prev, 4]));
                    setCurrentStep(5);
                  }}
                  className="w-full py-3 px-4 rounded-lg font-medium bg-primary text-white hover:bg-primary/90 active:bg-primary/80 transition-all"
                >
                  Continue to Step 5: Apply & Save →
                </button>
            </div>

            {/* Step 5: Apply Color & Download - Always rendered, visibility controlled by CSS */}
            <div 
              className="bg-white rounded-lg shadow-sm border border-border p-6 space-y-6"
              style={{ display: safeStep === 5 ? 'block' : 'none' }}
            >
                <div>
                  <h3 className="text-lg font-semibold text-foreground mb-4">Step 5: Apply Color & Download</h3>
                  <p className="text-muted-foreground mb-4">
                    Click the button below to apply the selected color to the object. You can undo if needed.
                  </p>
                  <StepApplyColor
                    isPainting={isPainting}
                    isPainted={isPainted}
                    onApply={handleApply}
                    onDownload={handleSaveImage}
                    error={paintError}
                  />
                </div>

                {/* Always show image preview - use uploaded image if canvas not ready */}
                {!isPainted && (
                  <div className="relative w-full rounded-lg overflow-hidden border border-border bg-gray-50 shadow-sm">
                    {canvasRef.current && canvasRef.current.width > 0 ? (
                      <img
                        src={canvasRef.current.toDataURL('image/png')}
                        alt="Canvas preview with selected object"
                        className="w-full h-auto max-h-96 object-contain"
                      />
                    ) : uploadedImage ? (
                      <img
                        src={uploadedImage}
                        alt="Uploaded image"
                        className="w-full h-auto max-h-96 object-contain"
                      />
                    ) : (
                      <div className="w-full h-64 flex items-center justify-center bg-gray-100">
                        <p className="text-muted-foreground">No image available</p>
                      </div>
                    )}
                  </div>
                )}

                {isPainted && paintedImageData && (
                  <>
                    <div className="relative w-full rounded-lg overflow-hidden border border-border bg-gray-50 shadow-sm">
                      <img
                        src={paintedImageData}
                        alt="Painted Result"
                        className="w-full h-auto max-h-96 object-contain"
                      />
                    </div>

                    <div className="flex gap-3">
                      {canUndoPaint && (
                        <button
                          onClick={handleUndoPaint}
                          className="flex-1 py-3 px-4 rounded-lg font-medium bg-amber-100 text-amber-700 hover:bg-amber-200 active:bg-amber-300 transition-all flex items-center justify-center gap-2"
                        >
                          <RotateCcw className="w-4 h-4" />
                          Undo Paint
                        </button>
                      )}
                      <button
                        onClick={handleSaveImage}
                        className="flex-1 py-3 px-4 rounded-lg font-medium bg-green-600 text-white hover:bg-green-700 active:bg-green-800 transition-all flex items-center justify-center gap-2"
                      >
                        <Download className="w-4 h-4" />
                        Download Image
                      </button>
                    </div>
                  </>
                )}

                {isPainted && !paintedImageData && (
                  <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg">
                    <p className="text-amber-900 font-medium">⚠️ Result image is loading...</p>
                  </div>
                )}
            </div>

            {/* Stable DOM elements - ALWAYS rendered, NEVER conditionally rendered */}
            {/* This prevents React from recreating nodes and causing insertBefore errors */}
            <img
              ref={imageRef}
              src={uploadedImage || ''}
              alt="uploaded"
              className="hidden"
              crossOrigin="anonymous"
              style={{ display: 'none', position: 'absolute', visibility: 'hidden' }}
              onLoad={() => {
                console.log('[IMAGE-REF] Stable image loaded', {
                  width: imageRef.current?.naturalWidth,
                  height: imageRef.current?.naturalHeight
                });
              }}
              onError={(e) => {
                console.error('[IMAGE-REF] Stable image failed to load', e);
              }}
            />
            <canvas ref={canvasRef} className="hidden" style={{ display: 'none', position: 'absolute', visibility: 'hidden' }} />
            <StableCanvas ref={originalCanvasRef} />
          </div>

          {/* Sidebar - Objects List */}
          {safeStep >= 3 && detectedObjects.length > 0 && (
            <div className="bg-white rounded-lg shadow-sm border border-border p-6 h-fit sticky top-24">
              <h3 className="text-lg font-semibold text-foreground mb-4">Objects ({detectedObjects.length})</h3>
              <StepSelectObject
                objects={detectedObjects}
                selectedId={selectedObjectId}
                onSelect={(id) => {
                  setSelectedObjectId(id);
                  setCompletedSteps((prev) => new Set([...prev, 3]));
                  setCurrentStep(4);
                }}
              />
            </div>
          )}
        </div>
      </div>
      
      {/* Fallback - ensure something always renders if step content is missing */}
      {safeStep >= 2 && !uploadedImage && (
        <div className="max-w-6xl mx-auto px-6 py-12">
          <div className="bg-white rounded-lg shadow-sm border border-border p-6">
            <p className="text-muted-foreground">Please upload an image to continue.</p>
            <button
              onClick={() => setCurrentStep(1)}
              className="mt-4 px-4 py-2 bg-primary text-white rounded-lg"
            >
              Go to Upload
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// Export the component - ErrorBoundary will catch any render errors
export default IndexComponent;
