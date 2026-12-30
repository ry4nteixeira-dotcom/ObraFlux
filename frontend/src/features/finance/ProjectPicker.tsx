/** A obra de uma conta ou de uma diária: só as que ainda recebem lançamento. */
import { useQuery } from '@tanstack/react-query'
import { Picker, type Picked } from '../../ui/Picker'
import { projectsQuery } from '../projects/api'

const useFound = (search: string, enabled: boolean) =>
  useQuery({ ...projectsQuery({ search, status: 'open', page_size: 6 }), enabled })

export function ProjectPicker(props: {
  value: Picked | null
  onPick: (project: Picked | null) => void
  error?: string
  optional?: boolean
}) {
  return <Picker label="Obra" plural="Obras" useFound={useFound} {...props} />
}
