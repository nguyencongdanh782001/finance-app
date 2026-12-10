import {
  OrderSource,
  OrderStatus,
  Prisma,
} from "@/app/generated/prisma/client";
import prisma from "@/lib/db";

export const COMPLETED_CUSTOMER_ORDER_STATUSES = [
  OrderStatus.DELIVERED,
  OrderStatus.COMPLETED,
] as const;

type DbClient = typeof prisma | Prisma.TransactionClient;

export type UserOrderStats = {
  totalOrders: number;
  totalSpent: number;
};

export async function getUserOrderStats(
  userId: number,
  client: DbClient = prisma,
): Promise<UserOrderStats> {
  const aggregate = await client.order.aggregate({
    where: {
      userId,
      source: OrderSource.ONLINE,
      status: { in: [...COMPLETED_CUSTOMER_ORDER_STATUSES] },
    },
    _count: { _all: true },
    _sum: { totalAmount: true },
  });

  return {
    totalOrders: aggregate._count._all,
    totalSpent: Number(aggregate._sum.totalAmount ?? 0),
  };
}

export async function getUsersOrderStats(
  userIds: number[],
  client: DbClient = prisma,
): Promise<Map<number, UserOrderStats>> {
  if (!userIds.length) return new Map();

  const grouped = await client.order.groupBy({
    by: ["userId"],
    where: {
      userId: { in: userIds },
      source: OrderSource.ONLINE,
      status: { in: [...COMPLETED_CUSTOMER_ORDER_STATUSES] },
    },
    _count: { _all: true },
    _sum: { totalAmount: true },
  });

  return new Map(
    grouped.flatMap((group) =>
      group.userId === null
        ? []
        : [
            [
              group.userId,
              {
                totalOrders: group._count._all,
                totalSpent: Number(group._sum.totalAmount ?? 0),
              },
            ] as const,
          ],
    ),
  );
}
