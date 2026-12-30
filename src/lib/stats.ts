/** Shape of the public live counters returned by /api/stats and the home page. */
export type LiveStatsData = {
  customers: number;
  providers: number;
  onlinePros: number;
  services: number;
  completedBookings: number;
  liveBookings: number;
  avgRating: number;
  areas: number;
  updatedAt: string;
};
