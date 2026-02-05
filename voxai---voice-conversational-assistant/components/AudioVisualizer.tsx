
import React, { useEffect, useRef } from 'react';

interface AudioVisualizerProps {
  isActive: boolean;
  color?: string;
}

const AudioVisualizer: React.FC<AudioVisualizerProps> = ({ isActive, color = '#3b82f6' }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!isActive || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    const bars = 20;
    const barWidth = 4;
    const gap = 4;
    
    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = color;

      for (let i = 0; i < bars; i++) {
        const height = isActive ? Math.random() * canvas.height * 0.8 + 5 : 4;
        const x = i * (barWidth + gap);
        const y = (canvas.height - height) / 2;
        
        // Draw rounded bars
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, height, 2);
        ctx.fill();
      }
      
      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [isActive, color]);

  return (
    <canvas 
      ref={canvasRef} 
      width={160} 
      height={40} 
      className="w-full max-w-[160px] h-10 opacity-70"
    />
  );
};

export default AudioVisualizer;
