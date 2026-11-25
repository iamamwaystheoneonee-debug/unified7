import { OrderBook, TradeTapeItem, Candlestick, AdvancedOrder } from '../../src/types';

/**
 * Legacy in-memory orderbook engine intentionally disabled.
 * Production market reads are served from the authenticated/live provider
 * adapter in api/routes/market.ts. Order placement is handled only by a
 * provider-authenticated exchange adapter; this class never fabricates trades.
 */
export class OrderBookEngine {
  public getOrderBook(_symbol: string): OrderBook {
    throw new Error('LIVE_EXCHANGE_ORDER_BOOK_REQUIRED');
  }
  public getTradeTape(_symbol: string): TradeTapeItem[] {
    return [];
  }
  public getCandles(_symbol: string, _timeframe = '1h'): Candlestick[] {
    return [];
  }
  public placeOrder(_order: Omit<AdvancedOrder, 'id' | 'filledSize' | 'status' | 'timestamp' | 'fee'>): AdvancedOrder {
    throw new Error('AUTHENTICATED_EXCHANGE_ORDER_ADAPTER_REQUIRED');
  }
  public getOrders(_symbol?: string): AdvancedOrder[] {
    return [];
  }
  public cancelOrder(_orderId: string): boolean {
    return false;
  }
}
export const globalOrderBook = new OrderBookEngine();
