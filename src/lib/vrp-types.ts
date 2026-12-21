/** Hợp đồng dữ liệu của module VRP (specs mục 9). Tính ở build time. */
export type Status = 'held' | 'lost' | 'none';
export type ValueKind = 'single' | 'vehicles-distance';

export interface VrpInstance {
  name: string;
  /** Vị trí 1-based trong bộ theo thứ tự trang CVRPLIB. */
  index: number;
  n: number | null;
  k: number | null;
  status: Status;
  /** CVRPLIB marks a proven-optimal solution ("Optimal" badge): no better BKS can exist. */
  optimal: boolean;
  /** false nếu chưa tải được lịch sử của instance. */
  hasHistory: boolean;
  bks: { value: number[]; holder: string; timestamp: string } | null;
  myBest: { value: number[] } | null;
  contributions: number;
  lastContribution: { timestamp: string; boundId: number } | null;
  boundsUrl: string;
  post: { title: string; url: string } | null;
}

export interface VrpSet {
  id: string;
  total: number;
  /** Instances with a proven-optimal solution (cannot be improved). */
  optimal: number;
  held: number;
  ever: number;
  contributions: number;
  cols: number;
  /** Columns on wide screens (>= 900px). */
  colsWide: number;
  /** Index (0-based) của instance chọn mặc định. */
  defaultIndex: number;
  instances: VrpInstance[];
}

export interface VrpProblem {
  id: 'cvrp' | 'vrptw';
  label: string;
  valueKind: ValueKind;
  held: number;
  sets: VrpSet[];
}

export interface RecentEvent {
  type: 'gained' | 'improved' | 'lost';
  instance: string;
  problem: string;
  set: string;
  value: number[];
  by?: string;
  timestamp: string;
}

export interface VrpModuleData {
  updatedAt: string | null;
  hasData: boolean;
  problems: VrpProblem[];
  recent: RecentEvent[];
}

export interface OverviewTotals {
  heldCount: number;
  totalContributions: number;
  everCount: number;
  setsWithResults: number;
  /** Nhãn các bài toán có kết quả, ví dụ "CVRP · VRPTW". */
  problemsWithResults: string;
}
