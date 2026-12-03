import { Pipe, type PipeTransform } from '@angular/core';

@Pipe({ name: 'relativeSeconds' })
export class RelativeSecondsPipe implements PipeTransform {
  transform(timestampMs: number | null, nowMs: number = Date.now()): string {
    if (timestampMs === null) return 'never';
    const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
    return `${diffSec} s ago`;
  }
}
