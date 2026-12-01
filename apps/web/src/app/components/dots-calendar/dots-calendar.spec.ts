import { TestBed } from '@angular/core/testing';
import { ImportantDate, Session } from '../../core/models';
import { DotsCalendar } from './dots-calendar';

describe('DotsCalendar', () => {
  it('renders category dots and recurring reminder occurrences including post-completion shift', () => {
    const fixture = TestBed.createComponent(DotsCalendar);
    fixture.componentRef.setInput('year', 2026);
    fixture.componentRef.setInput('month', 5);

    const sessions: Session[] = [
      {
        id: 's1',
        category_id: 'c1',
        title: 'Cita',
        started_at: new Date(2026, 4, 10, 14, 0).toISOString(),
        ended_at: new Date(2026, 4, 10, 16, 0).toISOString(),
        status: 'COMPLETED',
        had_intimacy: false,
        notes: null,
        created_by: null,
        created_at: '',
        updated_at: '',
        deleted_at: null,
        categories: {
          id: 'c1',
          name: 'Cita',
          color_hex: '#FF5C8A',
          icon_name: 'heart',
          sort_order: 1,
          is_default: true,
          created_at: '',
          updated_at: '',
          deleted_at: null,
        },
      },
    ];

    const dates: ImportantDate[] = [
      {
        id: 'd1',
        system_key: 'ANNIVERSARY',
        title: 'Aniversario',
        description: null,
        date_type: 'ANNUAL_MILESTONE',
        event_date: '2024-05-14',
        recurrence_interval_days: null,
        recurrence_day_of_month: null,
        notify_days_before: 1,
        last_completed_at: null,
        icon_name: 'heart',
        color_hex: '#FF5C8A',
        created_at: '',
        updated_at: '',
        deleted_at: null,
      },
      {
        id: 'd2',
        system_key: null,
        title: 'Ramitos cada 10 días',
        description: null,
        date_type: 'RECURRING_REMINDER',
        event_date: '2026-05-01',
        recurrence_interval_days: 10,
        recurrence_day_of_month: null,
        notify_days_before: 1,
        last_completed_at: new Date(2026, 4, 5, 12, 0).toISOString(),
        icon_name: 'sparkles',
        color_hex: '#4D96FF',
        created_at: '',
        updated_at: '',
        deleted_at: null,
      },
    ];

    fixture.componentRef.setInput('sessions', sessions);
    fixture.componentRef.setInput('importantDates', dates);
    fixture.componentRef.setInput('dayPhotos', {
      '2026-05-10': 'https://example.com/photo.jpg',
    });
    fixture.detectChanges();

    const cells = fixture.componentInstance.cells();
    const may10 = cells.find((c) => c.key === '2026-05-10');
    const may14 = cells.find((c) => c.key === '2026-05-14');
    const may05 = cells.find((c) => c.key === '2026-05-05');
    const may15 = cells.find((c) => c.key === '2026-05-15');
    const may25 = cells.find((c) => c.key === '2026-05-25');

    expect(may10?.dots.map((d) => d.color)).toEqual(['#FF5C8A']);
    expect(may10?.photoUrl).toBe('https://example.com/photo.jpg');
    expect(may14?.photoUrl).toBeNull();
    expect(may14?.hasEvent).toBe(true);
    // Completed on May 5 -> next occurrences are May 15 and May 25, NOT May 5
    expect(may05?.hasEvent).toBe(false);
    expect(may15?.hasEvent).toBe(true);
    expect(may25?.hasEvent).toBe(true);
  });
});
