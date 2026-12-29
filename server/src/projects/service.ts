import { generateApiKey } from './api-key.js'
import { Project, type ProjectRecord } from './project.model.js'

function publicProject(project: ProjectRecord) {
  return {
    id: project._id.toString(),
    name: project.name,
    ownerId: project.ownerId.toString(),
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  }
}

function owned(ownerId: string, projectId: string) {
  return { _id: projectId, ownerId, archivedAt: null }
}

export async function list(ownerId: string) {
  const projects = await Project.find({ ownerId, archivedAt: null }).sort({ createdAt: -1, _id: -1 })
  return projects.map(publicProject)
}

export async function create(ownerId: string, name: string) {
  await Project.init()
  const { apiKey, apiKeyHash } = generateApiKey()
  const project = await Project.create({ ownerId, name, apiKeyHash })
  return { project: publicProject(project), apiKey }
}

export async function get(ownerId: string, projectId: string) {
  const project = await Project.findOne(owned(ownerId, projectId))
  return project && publicProject(project)
}

export async function rename(ownerId: string, projectId: string, name: string) {
  const project = await Project.findOneAndUpdate(owned(ownerId, projectId),
    { $set: { name } }, { returnDocument: 'after', runValidators: true })
  return project && publicProject(project)
}

export async function archive(ownerId: string, projectId: string) {
  const result = await Project.updateOne(owned(ownerId, projectId),
    { $set: { archivedAt: new Date() }, $unset: { apiKeyHash: 1 } })
  return result.matchedCount === 1
}

export async function rotateKey(ownerId: string, projectId: string) {
  const { apiKey, apiKeyHash } = generateApiKey()
  const project = await Project.findOneAndUpdate(owned(ownerId, projectId),
    { $set: { apiKeyHash } }, { returnDocument: 'after', runValidators: true })
  return project && { project: publicProject(project), apiKey }
}
