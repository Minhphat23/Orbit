export type OrbitTheme = "light" | "dark";

export interface Profile {
  user_id: string;
  username: string;
  avatar_url: string;
  updated_at?: string;
}

export interface Conversation {
  id: string;
  name: string;
  is_group: boolean;
  avatar_url: string;
  wallpaper: string;
  invite_code?: string | null;
  created_by: string;
  last_message_text: string;
  last_message_at: string;
  streak_days?: number;
  last_streak_date?: string | null;
  created_at: string;
}

export interface ConversationMember {
  conversation_id: string;
  user_id: string;
  user_email: string;
  role: "admin" | "member";
  joined_at: string;
  username?: string;
  avatar_url?: string;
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
  sender_name: string;
  content: string;
  image_url: string;
  audio_url: string;
  vanish_at: string | null;
  reply_to_id?: string | null;
  created_at: string;
  reactions?: MessageReaction[];
}

export interface ConversationWithDetails extends Conversation {
  members: ConversationMember[];
}

export interface Friendship {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: "pending" | "accepted";
  created_at: string;
}

export interface DiscoverableUser {
  user_id: string;
  username: string;
  avatar_url: string;
  email: string;
}
