import { BadRequestException, Injectable } from '@nestjs/common';
import { parse } from 'csv-parse/sync';

@Injectable()
export class ShotsService {
  summarize(csv: string) {
    let rows: { carry_m?: string; ball_speed_mps?: string }[];
    try {
      rows = parse(csv, { columns: true, skip_empty_lines: true, trim: true, bom: true, to: 1001, max_record_size: 2000 });
    } catch {
      throw new BadRequestException('Supply valid CSV with carry_m and ball_speed_mps columns.');
    }
    if (!rows.length || rows.length > 1000) throw new BadRequestException('Use between 1 and 1000 data rows.');
    const measurements = rows.map((row) => {
      const carry = Number(row.carry_m);
      const speed = Number(row.ball_speed_mps);
      if (!row.carry_m || !row.ball_speed_mps || !Number.isFinite(carry) || !Number.isFinite(speed) || carry < 0 || speed < 0) {
        throw new BadRequestException('Every shot needs nonnegative carry_m and ball_speed_mps values.');
      }
      return { carry, speed };
    });
    const round = (total: number) => Number((total / rows.length).toFixed(2));
    return {
      shots: rows.length, averageCarryM: round(measurements.reduce((sum, shot) => sum + shot.carry, 0)),
      averageBallSpeedMps: round(measurements.reduce((sum, shot) => sum + shot.speed, 0)),
      longestCarryM: Math.max(...measurements.map((shot) => shot.carry)),
    };
  }
}
