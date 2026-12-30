import { useState } from 'react'
import { useQuery, type QueryKey, type UseQueryOptions } from '@tanstack/react-query'

/**
 * Para formulário de edição: só entrega o dado depois de buscado de novo. O formulário copia o que
 * recebe ao nascer, e a cópia guardada pode estar velha e ser gravada por cima do que é novo.
 */
export function useFresh<T, K extends QueryKey>(options: UseQueryOptions<T, Error, T, K>) {
  const query = useQuery({ ...options, refetchOnMount: 'always' })
  const name = JSON.stringify(options.queryKey)
  const [ready, setReady] = useState('')
  if (ready !== name && query.isFetchedAfterMount && query.isSuccess) setReady(name)
  // depois de entregue, uma busca de fundo não troca nem tira o que a pessoa está editando
  const open = ready === name
  return {
    data: open ? query.data : undefined,
    isPending: !open && !query.isError,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  }
}
