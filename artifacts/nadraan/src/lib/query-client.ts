import { QueryClient } from "@tanstack/react-query";
import { ApiError, getListCustomersQueryKey, getListProductsQueryKey } from "@workspace/api-client-react";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => {
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return false;
        return failureCount < 2;
      },
      staleTime: 30_000,
    },
  },
});

for (const queryKey of [getListCustomersQueryKey(), getListProductsQueryKey()]) {
  queryClient.setQueryDefaults(queryKey, { staleTime: 10 * 60 * 1000, gcTime: 60 * 60 * 1000 });
}
