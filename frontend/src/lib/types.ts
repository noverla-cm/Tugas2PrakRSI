export type Role = 'admin' | 'owner' | 'customer';

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
}

export interface Stall {
  id: number;
  ownerId: number;
  name: string;
  category: string | null;
  location: string | null;
  description: string | null;
  avgRating: number | null;
  reviewCount: number | null;
  createdAt?: string;
}

export interface StallInput {
  name: string;
  category: string;
  location: string;
  description: string;
}

export interface StallQuery {
  page: number;
  limit: number;
  search?: string;
  category?: string;
}

export interface StallPage {
  items: Stall[];
  total: number;
  page: number;
  limit: number;
}

export interface AuditMetadata {
  role?: string;
  ip_address?: string | null;
  user_agent?: string | null;
  result?: string;
  [key: string]: unknown;
}

export interface AuditLog {
  id: number;
  userId: number;
  userName: string | null;
  userEmail: string | null;
  action: string;
  targetTable: string;
  targetId: number;
  metadata: AuditMetadata | null;
  createdAt: string | null;
}

export interface AuditPagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface AuditLogPage {
  items: AuditLog[];
  pagination: AuditPagination;
}

export interface AuditLogQuery {
  page: number;
  pageSize: number;
  action?: string;
  targetTable?: string;
  targetId?: string;
  userId?: string;
  from?: string;
  to?: string;
}
