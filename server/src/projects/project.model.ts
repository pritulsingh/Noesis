import { model, Schema, type InferSchemaType, type Types } from 'mongoose'

const projectSchema = new Schema({
  name: { type: String, trim: true, required: true, maxlength: 100 },
  ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  apiKeyHash: {
    type: String,
    select: false,
    required(this: { archivedAt?: Date | null }) {
      return !this.archivedAt
    },
  },
  archivedAt: { type: Date, default: null },
}, { timestamps: true })

projectSchema.index({ ownerId: 1, archivedAt: 1, createdAt: -1, _id: -1 })
projectSchema.index({ apiKeyHash: 1 }, { unique: true, sparse: true })

export type ProjectRecord = InferSchemaType<typeof projectSchema> & { _id: Types.ObjectId }
export const Project = model('Project', projectSchema)
