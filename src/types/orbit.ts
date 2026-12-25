export type OrbitTheme = "light" | "dark";

export interface Profile {
  id: string;
  username: string | null;
  avatar_url: string | null;
  email?: string | null;
  updated_at?: string | null;
}

export interface Conversation {
  id: string;
  is_group: boolean;
  name: string | null;
  avatar_url: string | null;
  theme_bg: string | null;
  streak_days?: number;
  last_streak_date?: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ConversationMember {
  conversation_id: string;
  user_id: string;
  role: "admin" | "member";
  last_read_at: string;
  joined_at: string;
  username?: string | null;
  avatar_url?: string | null;
  email?: string | null;
}

export interface MessageReaction {
  id: string;
  message_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string | null;
  image_url: string | null;
  audio_url?: string | null;
  reply_to_id: string | null;
  expires_at: string | null;
  created_at: string;
  reactions?: MessageReaction[];
}

export interface ConversationWithDetails extends Conversation {
  members: ConversationMember[];
  last_message?: Message | null;
}

export interface Friendship {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: "pending" | "accepted";
  created_at: string;
  updated_at?: string;
}

export interface DiscoverableUser {
  user_id: string;
  username: string;
  avatar_url: string | null;
  email: string;
}
