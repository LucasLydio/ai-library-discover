export interface EventItem {
  slug: string; title: string; description: string; date: string; dateLabel: string;
  location: string; category: string; details: string; status: 'Open' | 'Closed';
  topics?: string[]; format?: string; level?: string; capacity?: number;
}
