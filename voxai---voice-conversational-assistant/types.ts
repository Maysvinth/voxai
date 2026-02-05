
export enum MessageRole {
  USER = 'user',
  ASSISTANT = 'assistant',
  SYSTEM = 'system'
}

export interface ChatMessage {
  id: string;
  role: MessageRole;
  text: string;
  timestamp: Date;
  isAudio?: boolean;
}

export interface VoiceState {
  isActive: boolean;
  isListening: boolean;
  isThinking: boolean;
  isSpeaking: boolean;
}
