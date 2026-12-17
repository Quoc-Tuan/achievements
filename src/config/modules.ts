export type Shape = 'circle' | 'star';

export interface VrpConfig {
  enabled: boolean;
  problems: ('cvrp' | 'vrptw')[];
  /** Danh sách bộ hiển thị theo bài toán, hoặc 'auto' = mọi bộ có instance. */
  sets: Record<'cvrp' | 'vrptw', string[] | 'auto'>;
  accent: string;
  shape: Shape;
  showRecent: boolean;
  staleAfterDays: number;
}

export const modules: { vrp: VrpConfig; showPlaceholders: boolean } = {
  vrp: {
    enabled: true,
    problems: ['cvrp', 'vrptw'],
    // 'auto' = hiển thị mọi bộ có trong dữ liệu crawl (chọn bộ crawl ở src/config/crawl.params.json)
    sets: { cvrp: 'auto', vrptw: 'auto' },
    accent: '#C77D00', // chấm/vòng; màu chữ link được làm đậm tự động từ màu này
    shape: 'circle',
    showRecent: true,
    staleAfterDays: 7,
  },
  showPlaceholders: false,
};
