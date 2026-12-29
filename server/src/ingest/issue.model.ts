import { model, Schema } from 'mongoose'
import { severitySchema, statusSchema } from './validation.js'

const issueSchema = new Schema({
  projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
  fingerprint: { type: String, required: true },
  message: { type: String, required: true },
  service: { type: String, required: true },
  severity: { type: String, enum: severitySchema.options, required: true },
  status: { type: String, enum: statusSchema.options, required: true },
  occurrenceCount: { type: Number, required: true, min: 1 },
  firstSeen: { type: Date, required: true },
  lastSeen: { type: Date, required: true },
}, { timestamps: true })

issueSchema.index({ projectId: 1, fingerprint: 1 }, { unique: true })
issueSchema.index({ projectId: 1, lastSeen: -1, _id: -1 })
issueSchema.index({ projectId: 1, firstSeen: -1, _id: -1 })
issueSchema.index({ projectId: 1, occurrenceCount: -1, _id: -1 })
export const Issue = model('Issue', issueSchema)
