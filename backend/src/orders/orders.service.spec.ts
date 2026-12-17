import { BadRequestException, Logger } from '@nestjs/common';
import { OrdersService } from './orders.service';
import { SupabaseService } from '../supabase/supabase.service';

type UpdateCall = {
  payload: Record<string, unknown>;
  filters: Record<string, unknown>;
};

function makeSupabase(options: {
  rpcResult?: {
    data: unknown;
    error: { code?: string; message: string } | null;
  };
  updateErrors?: Array<{ message: string } | null>;
}) {
  const updates: UpdateCall[] = [];

  const admin = {
    rpc: jest.fn().mockResolvedValue(
      options.rpcResult ?? { data: { ok: true }, error: null },
    ),
    from: jest.fn((table: string) => {
      if (table !== 'orders') {
        throw new Error(`Unexpected table: ${table}`);
      }

      return {
        update: jest.fn((payload: Record<string, unknown>) => {
          const call: UpdateCall = { payload, filters: {} };
          updates.push(call);
          const error =
            (options.updateErrors ?? [])[updates.length - 1] ?? null;

          return {
            eq: jest.fn((column: string, value: unknown) => {
              call.filters[column] = value;

              return {
                eq: jest.fn((nextColumn: string, nextValue: unknown) => {
                  call.filters[nextColumn] = nextValue;
                  return Promise.resolve({ error });
                }),
              };
            }),
          };
        }),
      };
    }),
  };

  return {
    supabase: { admin } as unknown as SupabaseService,
    admin,
    updates,
  };
}

describe('OrdersService.cancelOrder', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('persists reason and notes as a single cancellation_reason value', async () => {
    const { supabase, admin, updates } = makeSupabase({});
    const service = new OrdersService(supabase);

    const result = await service.cancelOrder(
      'cust-1',
      'order-1',
      'wrong_address',
      'gate 2',
    );

    expect(admin.rpc).toHaveBeenCalledWith('cancel_order', {
      p_order_id: 'order-1',
      p_customer_id: 'cust-1',
    });
    expect(result).toEqual({ ok: true });
    expect(updates).toHaveLength(1);
    expect(updates[0].payload).toEqual({
      cancellation_reason: 'wrong_address: gate 2',
    });
    expect(updates[0].filters).toEqual({
      id: 'order-1',
      customer_id: 'cust-1',
    });
  });

  it('falls back to the plain reason when the combined value is rejected', async () => {
    const { supabase, updates } = makeSupabase({
      updateErrors: [{ message: 'invalid input value for enum' }, null],
    });
    const service = new OrdersService(supabase);

    const result = await service.cancelOrder(
      'cust-1',
      'order-1',
      'wrong_address',
      'gate 2',
    );

    expect(result).toEqual({ ok: true });
    expect(updates.map((u) => u.payload.cancellation_reason)).toEqual([
      'wrong_address: gate 2',
      'wrong_address',
    ]);
  });

  it('still returns the cancellation when every reason update fails', async () => {
    const { supabase, updates } = makeSupabase({
      updateErrors: [{ message: 'column does not exist' }],
    });
    const service = new OrdersService(supabase);

    await expect(
      service.cancelOrder('cust-1', 'order-1', 'other'),
    ).resolves.toEqual({ ok: true });
    expect(updates).toHaveLength(1);
  });

  it('skips the orders update when no reason is supplied', async () => {
    const { supabase, admin } = makeSupabase({});
    const service = new OrdersService(supabase);

    await expect(
      service.cancelOrder('cust-1', 'order-1'),
    ).resolves.toEqual({ ok: true });
    expect(admin.from).not.toHaveBeenCalled();
  });

  it('surfaces RPC business errors as BadRequestException', async () => {
    const { supabase, admin } = makeSupabase({
      rpcResult: {
        data: null,
        error: { code: 'P0001', message: 'Order cannot be cancelled' },
      },
    });
    const service = new OrdersService(supabase);

    await expect(
      service.cancelOrder('cust-1', 'order-1'),
    ).rejects.toThrow(BadRequestException);
    expect(admin.from).not.toHaveBeenCalled();
  });
});
