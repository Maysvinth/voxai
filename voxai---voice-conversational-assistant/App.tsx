
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { ChatMessage, MessageRole, VoiceState } from './types';
import { createBlob, decode, decodeAudioData } from './services/audioUtils';
import AudioVisualizer from './components/AudioVisualizer';
import ChatBubble from './components/ChatBubble';

// --- Constants ---
const MODEL_NAME = 'gemini-2.5-flash-native-audio-preview-12-2025';
const SAMPLE_RATE_IN = 16000;
const SAMPLE_RATE_OUT = 24000;

const App: React.FC = () => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isLive, setIsLive] = useState(false);
  const [voiceState, setVoiceState] = useState<VoiceState>({
    isActive: false,
    isListening: false,
    isThinking: false,
    isSpeaking: false
  });
  const [error, setError] = useState<string | null>(null);

  // Audio Context Refs
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const audioSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef(0);
  const sessionRef = useRef<any>(null);
  const scriptProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Transcriptions Refs
  const currentInputTransRef = useRef('');
  const currentOutputTransRef = useRef('');

  // Scroll to bottom
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Add Message Helper
  const addMessage = (role: MessageRole, text: string) => {
    setMessages(prev => [
      ...prev,
      { id: Math.random().toString(36).substr(2, 9), role, text, timestamp: new Date() }
    ]);
  };

  // --- Session Management ---
  const startSession = async () => {
    try {
      if (!process.env.API_KEY) {
        throw new Error("Missing API Key. Ensure process.env.API_KEY is configured.");
      }

      setError(null);
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      
      // Initialize Audio Contexts
      inputAudioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: SAMPLE_RATE_IN });
      outputAudioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: SAMPLE_RATE_OUT });

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      
      const sessionPromise = ai.live.connect({
        model: MODEL_NAME,
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Puck' } },
          },
          systemInstruction: 'You are Vox, a friendly and highly capable AI voice assistant. Keep your spoken responses concise and natural. You are talking to the user via real-time audio. Use the transcriptions provided to keep track of the conversation.',
          outputAudioTranscription: {},
          inputAudioTranscription: {},
        },
        callbacks: {
          onopen: () => {
            console.log("Session Opened");
            setIsLive(true);
            setVoiceState(v => ({ ...v, isActive: true, isListening: true }));

            // Start streaming microphone
            const source = inputAudioCtxRef.current!.createMediaStreamSource(stream);
            scriptProcessorRef.current = inputAudioCtxRef.current!.createScriptProcessor(4096, 1, 1);
            
            scriptProcessorRef.current.onaudioprocess = (e) => {
              const inputData = e.inputBuffer.getChannelData(0);
              const pcmBlob = createBlob(inputData);
              sessionPromise.then(session => {
                session.sendRealtimeInput({ media: pcmBlob });
              });
            };

            source.connect(scriptProcessorRef.current);
            scriptProcessorRef.current.connect(inputAudioCtxRef.current!.destination);
          },
          onmessage: async (message: LiveServerMessage) => {
            // Audio Output
            const audioData = message.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
            if (audioData && outputAudioCtxRef.current) {
                setVoiceState(v => ({ ...v, isSpeaking: true, isThinking: false }));
                nextStartTimeRef.current = Math.max(nextStartTimeRef.current, outputAudioCtxRef.current.currentTime);
                const audioBuffer = await decodeAudioData(decode(audioData), outputAudioCtxRef.current, SAMPLE_RATE_OUT, 1);
                const source = outputAudioCtxRef.current.createBufferSource();
                source.buffer = audioBuffer;
                source.connect(outputAudioCtxRef.current.destination);
                source.onended = () => {
                  audioSourcesRef.current.delete(source);
                  if (audioSourcesRef.current.size === 0) {
                    setVoiceState(v => ({ ...v, isSpeaking: false }));
                  }
                };
                source.start(nextStartTimeRef.current);
                nextStartTimeRef.current += audioBuffer.duration;
                audioSourcesRef.current.add(source);
            }

            // Transcriptions
            if (message.serverContent?.inputTranscription) {
              currentInputTransRef.current += message.serverContent.inputTranscription.text;
            }
            if (message.serverContent?.outputTranscription) {
              currentOutputTransRef.current += message.serverContent.outputTranscription.text;
            }

            if (message.serverContent?.turnComplete) {
              const uText = currentInputTransRef.current.trim();
              const aText = currentOutputTransRef.current.trim();
              if (uText) addMessage(MessageRole.USER, uText);
              if (aText) addMessage(MessageRole.ASSISTANT, aText);
              
              currentInputTransRef.current = '';
              currentOutputTransRef.current = '';
            }

            if (message.serverContent?.interrupted) {
              audioSourcesRef.current.forEach(s => s.stop());
              audioSourcesRef.current.clear();
              nextStartTimeRef.current = 0;
              setVoiceState(v => ({ ...v, isSpeaking: false }));
            }
          },
          onerror: (e) => {
            console.error("Session Error", e);
            setError("Connection error. Please try again.");
            stopSession();
          },
          onclose: () => {
            console.log("Session Closed");
            setIsLive(false);
          }
        }
      });

      sessionRef.current = await sessionPromise;
    } catch (err: any) {
      console.error(err);
      setError(err.message || "Failed to start session");
    }
  };

  const stopSession = () => {
    if (sessionRef.current) {
      sessionRef.current.close();
      sessionRef.current = null;
    }
    if (scriptProcessorRef.current) {
      scriptProcessorRef.current.disconnect();
      scriptProcessorRef.current = null;
    }
    if (inputAudioCtxRef.current) {
      inputAudioCtxRef.current.close();
      inputAudioCtxRef.current = null;
    }
    if (outputAudioCtxRef.current) {
      outputAudioCtxRef.current.close();
      outputAudioCtxRef.current = null;
    }
    setIsLive(false);
    setVoiceState({
      isActive: false,
      isListening: false,
      isThinking: false,
      isSpeaking: false
    });
  };

  // Fallback Text Input
  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;

    const userText = inputText.trim();
    setInputText('');
    addMessage(MessageRole.USER, userText);

    try {
        const ai = new GoogleGenAI({ apiKey: process.env.API_KEY! });
        const response = await ai.models.generateContent({
            model: 'gemini-3-flash-preview',
            contents: userText,
            config: {
                systemInstruction: "You are Vox, a helpful AI assistant. You are currently in text mode. Keep responses concise."
            }
        });
        addMessage(MessageRole.ASSISTANT, response.text || "I'm sorry, I couldn't process that.");
    } catch (err) {
        addMessage(MessageRole.ASSISTANT, "Error: Unable to connect to AI backend.");
    }
  };

  return (
    <div className="flex flex-col h-screen max-w-4xl mx-auto px-4 py-8">
      {/* Header */}
      <header className="flex items-center justify-between mb-8 px-2">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center shadow-lg shadow-blue-900/40">
            <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
            </svg>
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">VoxAI</h1>
            <div className="flex items-center gap-2">
              <div className={`w-2 h-2 rounded-full ${isLive ? 'bg-green-500 animate-pulse' : 'bg-zinc-700'}`}></div>
              <span className="text-[10px] uppercase tracking-widest text-zinc-500 font-medium">
                {isLive ? 'Live Voice Active' : 'Offline'}
              </span>
            </div>
          </div>
        </div>
        
        {isLive && (
          <button 
            onClick={stopSession}
            className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-lg text-xs font-semibold text-zinc-400 transition-colors"
          >
            END SESSION
          </button>
        )}
      </header>

      {/* Main Chat Window */}
      <main className="flex-1 overflow-y-auto mb-6 glass-panel rounded-3xl p-4 md:p-6 custom-scrollbar">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4">
            <div className="w-20 h-20 mb-6 rounded-full bg-zinc-900 flex items-center justify-center border border-zinc-800">
               <svg className="w-10 h-10 text-zinc-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
               </svg>
            </div>
            <h2 className="text-xl font-semibold mb-2 text-zinc-200">Welcome to VoxAI</h2>
            <p className="text-zinc-500 max-w-sm">Start a real-time voice conversation by tapping the microphone or type your message below.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {messages.map((m) => (
              <ChatBubble key={m.id} message={m} />
            ))}
            <div ref={chatEndRef} />
          </div>
        )}
      </main>

      {/* Controls Footer */}
      <footer className="space-y-4">
        {/* Voice Feedback Visualizer */}
        {isLive && (
          <div className="flex justify-center items-center py-4 glass-panel rounded-2xl mb-4 border-blue-900/30">
            <div className="flex items-center gap-6">
               <div className="flex flex-col items-center">
                  <span className="text-[10px] text-blue-400 font-bold uppercase mb-2 tracking-tighter">You</span>
                  <AudioVisualizer isActive={voiceState.isListening} color="#3b82f6" />
               </div>
               <div className="h-8 w-px bg-zinc-800"></div>
               <div className="flex flex-col items-center">
                  <span className="text-[10px] text-purple-400 font-bold uppercase mb-2 tracking-tighter">Vox</span>
                  <AudioVisualizer isActive={voiceState.isSpeaking} color="#a855f7" />
               </div>
            </div>
          </div>
        )}

        {error && (
            <div className="p-3 bg-red-900/20 border border-red-900/40 rounded-xl text-red-400 text-xs text-center">
                {error}
            </div>
        )}

        <div className="flex items-center gap-3">
          {/* Microphone Toggle */}
          {!isLive ? (
            <button 
              onClick={startSession}
              className="group relative flex items-center justify-center w-14 h-14 bg-blue-600 hover:bg-blue-500 rounded-2xl shadow-xl shadow-blue-600/30 transition-all active:scale-95"
            >
              <div className="absolute inset-0 rounded-2xl bg-blue-400 opacity-0 group-hover:animate-ping pointer-events-none"></div>
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
              </svg>
            </button>
          ) : (
            <button 
              onClick={stopSession}
              className="flex items-center justify-center w-14 h-14 bg-red-600 hover:bg-red-500 rounded-2xl shadow-xl shadow-red-600/30 transition-all active:scale-95"
            >
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}

          {/* Fallback Text Input */}
          <form onSubmit={handleTextSubmit} className="flex-1 relative">
            <input 
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={isLive ? "Speak now or type here..." : "Type a message..."}
              className="w-full bg-zinc-900 border border-zinc-800 text-zinc-100 rounded-2xl px-5 py-4 focus:outline-none focus:ring-2 focus:ring-blue-600/50 transition-all placeholder:text-zinc-600"
            />
            <button 
              type="submit"
              disabled={!inputText.trim()}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-2 text-zinc-500 hover:text-blue-500 disabled:opacity-0 transition-all"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
              </svg>
            </button>
          </form>
        </div>
        
        <p className="text-[10px] text-center text-zinc-600 font-medium">
          Powered by Gemini 2.5 Native Audio &middot; Optimized for low-latency voice interaction
        </p>
      </footer>
    </div>
  );
};

export default App;
