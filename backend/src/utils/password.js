import bcrypt from 'bcrypt'

const COST_FACTOR = 12

export const hashPassword = (password) => bcrypt.hash(password, COST_FACTOR)
export const verifyPassword = (password, hash) => bcrypt.compare(password, hash)
