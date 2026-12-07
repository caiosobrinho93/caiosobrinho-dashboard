import type { DashboardData, Settings } from "./types";
import { stableUuid } from "./utils";

export const DATA_VERSION = 1;

export function createEmptyData(settings: Partial<Settings> = {}): DashboardData {
  return {
    version: DATA_VERSION,
    tasks: [],
    shopping: [],
    transactions: [],
    media: [],
    goals: [],
    notes: [],
    settings: {
      name: "Você",
      monthlyBudget: 0,
      accent: "azul",
      demoBannerDismissed: true,
      ...settings,
    },
  };
}

// Known historical demo IDs are recognized only in guest storage, never deleted from the cloud.
const legacyDemoIds = new Set(["seed-tx-salario","seed-tx-freela","seed-tx-aluguel","seed-tx-mercado","seed-tx-internet","seed-tx-academia","seed-tx-jantar","seed-tx-uber","seed-tx-spotify","seed-tx-curso","seed-tx-farmacia","seed-tx-eletronicos","seed-task-1","seed-task-2","seed-task-3","seed-task-4","seed-task-5","seed-task-6","seed-task-7","seed-task-8","seed-shop-1","seed-shop-2","seed-shop-3","seed-shop-4","seed-shop-5","seed-shop-6","seed-shop-7","seed-shop-8","seed-shop-9","seed-media-1","seed-media-2","seed-media-3","seed-media-4","seed-media-5","seed-media-6","seed-media-7","seed-media-8","seed-media-9","seed-goal-1","seed-goal-2","seed-goal-3","seed-goal-4","seed-note-1","seed-note-2","seed-note-3","seed-note-4","seed-m1-salario","seed-m1-aluguel","seed-m1-mercado","seed-m1-transporte","seed-m1-lazer","seed-m2-salario","seed-m2-aluguel","seed-m2-mercado","seed-m2-transporte","seed-m2-lazer","seed-m2-freela","seed-m3-salario","seed-m3-aluguel","seed-m3-mercado","seed-m3-transporte","seed-m3-lazer","seed-m4-salario","seed-m4-aluguel","seed-m4-mercado","seed-m4-transporte","seed-m4-lazer","seed-m4-freela","seed-m5-salario","seed-m5-aluguel","seed-m5-mercado","seed-m5-transporte","seed-m5-lazer"].map(stableUuid));
export function withoutGuestDemo(data: DashboardData): DashboardData {
  const keep = <T extends { id: string }>(rows: T[]) => rows.filter(row => !legacyDemoIds.has(stableUuid(row.id)));
  return { ...data, tasks:keep(data.tasks), shopping:keep(data.shopping), transactions:keep(data.transactions), media:keep(data.media), goals:keep(data.goals), notes:keep(data.notes), settings:{...data.settings,demoBannerDismissed:true} };
}
