export class LocalDataConflictError extends Error {
  constructor(reason: 'changed' | 'cleared' | 'upgraded') {
    super(
      reason === 'cleared'
        ? '本機資料已在其他分頁刪除，這個分頁不會再保存資料。請重新整理。'
        : reason === 'changed'
          ? '本機資料已由其他分頁更新，未覆寫資料。請先保留尚未保存的內容，再重新整理。'
          : '本機資料庫版本已變更，請重新整理後再操作。',
    );
    this.name = 'LocalDataConflictError';
  }
}
