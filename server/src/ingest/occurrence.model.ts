import { model, Schema } from 'mongoose'

const occurrenceSchema = new Schema({
  issueId: { type: Schema.Types.ObjectId, ref: 'Issue', required: true },
  stackTrace: String,
  metadata: { type: Map, of: String },
  occurredAt: { type: Date, required: true },
})

occurrenceSchema.index({ issueId: 1, occurredAt: -1, _id: -1 })
export const Occurrence = model('Occurrence', occurrenceSchema)
