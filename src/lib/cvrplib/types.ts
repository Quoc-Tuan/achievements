/** Giá trị bound: CVRP là [quãng đường]; VRPTW là [số xe, quãng đường]. So sánh từ điển. */
export type BoundValue = number[];

export type ProblemId = 'cvrp' | 'vrptw';

export interface InstanceRef {
  name: string;
  boundsId: number;
  /** BKS hiển thị trên trang danh sách (null nếu chưa có). Dùng để phát hiện thay đổi khi crawl tăng dần. */
  listBks: BoundValue | null;
}

export interface InstanceSet {
  id: string;
  instances: InstanceRef[];
}

export interface ProblemData {
  id: ProblemId;
  sets: InstanceSet[];
}

export interface InstancesFile {
  fetchedAt: string;
  problems: ProblemData[];
}

export interface BoundRow {
  boundId: number;
  value: BoundValue;
  /** Mọi badge trạng thái của dòng (vd. "BKS", "Optimal"). */
  statuses: string[];
  isBks: boolean;
  /** Nguyên văn ô Reported By (đã gộp khoảng trắng): "User: ... Reported by ...". */
  reportedBy: string;
  /** Loại người báo nếu trang ghi rõ. */
  reporterKind: 'user' | 'team' | null;
  /** Tên sau "User:" / "Team:" (null nếu chỉ có comment). */
  reporterName: string | null;
  comment: string;
  /** ISO không múi giờ, đúng như CVRPLIB hiển thị: 2026-12-17T07:10:02 */
  timestamp: string;
}

export interface HistoryFile {
  instance: string;
  boundsId: number;
  fetchedAt: string;
  rows: BoundRow[];
}
