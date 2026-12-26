export type OrbitTheme = "system" | "light" | "dark";

export interface Profile {
  user_id: string;
  username: string;
  avatar_url: string;
  show_online?: boolean;
  last_seen_at?: string | null;
  updated_at?: string;
}

export interface Conversation {
  id: string;
  name: string;
  is_group: boolean;
  avatar_url: string;
  wallpaper: string;
  invite_code?: string | null;
  pinned_message_id?: string | null;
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
  last_read_at?: string | null;
  nickname?: string;
  is_muted?: boolean;
  is_pinned?: boolean;
  is_archived?: boolean;
  is_hidden?: boolean;
  manual_unread?: boolean;
  show_online?: boolean;
  last_seen_at?: string | null;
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

export interface MessageLocation {
  lat: number;
  lng: number;
  label?: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  sender_name: string;
  content: string;
  image_url: string;
  audio_url: string;
  file_url?: string;
  file_name?: string;
  file_size?: number;
  attachments?: string[];
  location?: MessageLocation | null;
  vanish_at: string | null;
  reply_to_id?: string | null;
  edited_at?: string | null;
  is_unsent?: boolean;
  view_once?: boolean;
  viewed_by?: string[];
  optimisticStatus?: "sending" | "failed";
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

export interface ChatPollVote {
  poll_id: string;
  user_id: string;
  option_index: number;
  created_at: string;
}

export interface ChatPoll {
  id: string;
  conversation_id: string;
  created_by: string;
  question: string;
  options: string[];
  created_at: string;
  votes: ChatPollVote[];
}

export interface UserNote {
  user_id: string;
  content: string;
  created_at: string;
  expires_at: string;
  username?: string;
  avatar_url?: string;
}

export interface ChatReminder {
  id: string;
  conversation_id: string;
  created_by: string;
  title: string;
  remind_at: string;
  created_at: string;
}

export interface ScheduledMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  sender_name: string;
  content: string;
  send_at: string;
  sent: boolean;
  created_at: string;
}

export interface BlockedUser {
  blocker_id: string;
  blocked_id: string;
  created_at: string;
}
