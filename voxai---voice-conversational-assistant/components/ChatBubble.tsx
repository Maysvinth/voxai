
import React from 'react';
import { ChatMessage, MessageRole } from '../types';

interface ChatBubbleProps {
  message: ChatMessage;
}

const ChatBubble: React.FC<ChatBubbleProps> = ({ message }) => {
  const isAssistant = message.role === MessageRole.ASSISTANT;

  return (
    <div className={`flex flex-col mb-6 ${isAssistant ? 'items-start' : 'items-end'}`}>
      <div className={`max-w-[85%] md:max-w-[70%] p-4 rounded-2xl ${
        isAssistant 
          ? 'bg-zinc-900 border border-zinc-800 text-zinc-100 rounded-bl-none' 
          : 'bg-blue-600 text-white rounded-br-none shadow-lg shadow-blue-900/20'
      }`}>
        <p className="text-sm md:text-base leading-relaxed whitespace-pre-wrap">{message.text}</p>
        <div className={`mt-2 text-[10px] opacity-40 uppercase tracking-widest font-bold ${isAssistant ? 'text-zinc-400' : 'text-blue-100'}`}>
          {message.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </div>
      </div>
    </div>
  );
};

export default ChatBubble;
