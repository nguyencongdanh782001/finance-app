import {
  PaymentStatus,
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
      status: { in: [...COMPLETED_CUSTOMER_ORDER_STATUSES] },
      paymentStatus: {
        in: [PaymentStatus.PAID, PaymentStatus.PARTIALLY_REFUNDED],
      },
      paidAmount: { gt: 0 },
    },
    _count: { _all: true },
    _sum: { paidAmount: true, shippingFee: true },
  });

  return {
    totalOrders: aggregate._count._all,
    totalSpent: Math.max(
      0,
      Number(aggregate._sum.paidAmount ?? 0) -
        Number(aggregate._sum.shippingFee ?? 0),
    ),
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
      status: { in: [...COMPLETED_CUSTOMER_ORDER_STATUSES] },
      paymentStatus: {
        in: [PaymentStatus.PAID, PaymentStatus.PARTIALLY_REFUNDED],
      },
      paidAmount: { gt: 0 },
    },
    _count: { _all: true },
    _sum: { paidAmount: true, shippingFee: true },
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
                totalSpent: Math.max(
                  0,
                  Number(group._sum.paidAmount ?? 0) -
                    Number(group._sum.shippingFee ?? 0),
                ),
              },
            ] as const,
          ],
    ),
  );
}
