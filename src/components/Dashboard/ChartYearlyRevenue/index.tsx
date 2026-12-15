"use client";

import { RESPONSE_CODES } from "@/constant/codes";
import { financeAPI } from "@/endpoint/financeAPI";
import { YearlyRevenueResponse } from "@/interface/financeAPI";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import MonthlyRevenueChart from "./MonthlyRevenueChart";

const ChartYearlyRevenue = ({ isLoading }: { isLoading: boolean }) => {
  const now = new Date();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const urlYear = Number(searchParams.get("year"));
  const defaultYear = urlYear || now.getFullYear();
  const [yearlyRevenueData, setYearlyRevenueData] = useState<
    YearlyRevenueResponse | undefined
  >(undefined);

  useEffect(() => {
    const fetchData = async () => {
      const res = await financeAPI.getYearlyRevenue(defaultYear);
      if (res.code === RESPONSE_CODES.success) {
        setYearlyRevenueData(res.data);
      }
    };
    if (!isLoading) {
      fetchData().catch((error: unknown) => {
        console.error("Không thể tải dữ liệu thống kê theo năm", error);
      });
    }
  }, [defaultYear, searchParams.toString(), pathname.toString(), isLoading]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <p className="text-base font-semibold text-slate-800">
          Thống kê chi tiết các tháng
        </p>
        <p className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-primary">
          Năm {defaultYear}
        </p>
      </div>
      <MonthlyRevenueChart
        data={yearlyRevenueData?.data || []}
        isLoading={isLoading}
      />
    </div>
  );
};

export default ChartYearlyRevenue;
