"use client";
import { MonthlyResponse } from "@/interface/financeAPI";
import SelectMontYear from "../SelectMonthYear";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { financeAPI } from "@/endpoint/financeAPI";
import { RESPONSE_CODES } from "@/constant/codes";
import BlockDate from "./BlockDate";
import BlockTotalExpense from "./BlockTotalExpense";
import BlockTotalProfit from "./BlockTotalProfit";

const ListDate = () => {
  const now = new Date();
  const searchParams = useSearchParams();
  const urlYear = Number(searchParams.get("year"));
  const urlMonth = Number(searchParams.get("month"));
  const defaultYear = urlYear || now.getFullYear();

  const defaultMonth = urlMonth || now.getMonth() + 1;

  const [monthlyData, setMonthlyData] = useState<MonthlyResponse | undefined>(
    undefined,
  );
  const [year, setYear] = useState(defaultYear);
  const [month, setMonth] = useState(defaultMonth);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      setIsLoading(true);
      const res = await financeAPI.getMonthlyData(year, month);
      if (res.code === RESPONSE_CODES.success) {
        setMonthlyData(res.data);
      }
      setIsLoading(false);
    };
    fetchData().catch((error: unknown) => {
      console.error("Không thể tải dữ liệu theo tháng", error);
      setIsLoading(false);
    });
  }, [year, month]);

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <BlockTotalExpense
          totalExpense={Number(monthlyData?.totalExpense)}
          isLoading={isLoading}
        />
        <BlockTotalProfit
          profit={Number(monthlyData?.profit)}
          isLoading={isLoading}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-base font-semibold text-slate-800">
            Chi tiết tháng
          </p>
          <SelectMontYear
            year={year}
            month={month}
            setYear={setYear}
            setMonth={setMonth}
            id={monthlyData?.id}
          />
        </div>
        <BlockDate
          year={year}
          month={month}
          days={monthlyData?.days || []}
          isLoading={isLoading}
        />
      </div>
    </div>
  );
};

export default ListDate;
