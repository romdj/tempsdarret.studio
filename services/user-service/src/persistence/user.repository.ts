import { Types } from 'mongoose';
import { User, CreateUserRequest, UpdateUserRequest } from '../shared/contracts/users.dto';
import { UserModel, UserDocument } from '../shared/contracts/users.mongoose';

export interface UserListOptions {
  studioId: string;
  role?: string;
  isActive?: boolean;
  search?: string;
  page: number;
  limit: number;
}

export interface UserCountOptions {
  studioId: string;
  role?: string;
  isActive?: boolean;
  search?: string;
}

export class UserRepository {
  async create(data: CreateUserRequest & { studioId: string }): Promise<User> {
    const user = new UserModel(data);
    const savedUser = await user.save();
    return this.documentToUser(savedUser);
  }

  async findById(id: string, studioId: string): Promise<User | null> {
    // A malformed id is simply an id no user can have — treat it as not found
    // rather than letting Mongoose throw a CastError.
    if (!Types.ObjectId.isValid(id)) {
      return null;
    }

    const user = await UserModel.findOne({ _id: id, studioId });
    return user ? this.documentToUser(user) : null;
  }

  async findByEmail(email: string, studioId: string): Promise<User | null> {
    const user = await UserModel.findOne({ studioId, email: email.toLowerCase() });
    return user ? this.documentToUser(user) : null;
  }

  async update(id: string, data: UpdateUserRequest, studioId: string): Promise<User> {
    const updatedUser = await UserModel.findOneAndUpdate(
      { _id: id, studioId },
      { ...data, updatedAt: new Date() }, 
      { new: true }
    );
    
    if (!updatedUser) {
      throw new Error('User not found');
    }
    
    return this.documentToUser(updatedUser);
  }

  async list(options: UserListOptions): Promise<User[]> {
    const filter: Record<string, unknown> = { studioId: options.studioId };

    // Apply filters
    if (options.role) {
      filter['role'] = options.role;
    }
    if (options.isActive !== undefined) {
      filter['isActive'] = options.isActive;
    }

    // Handle text search
    if (options.search) {
      filter['$or'] = [
        { name: { $regex: options.search, $options: 'i' } },
        { email: { $regex: options.search, $options: 'i' } }
      ];
    }

    const skip = (options.page - 1) * options.limit;
    
    const users = await UserModel
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(options.limit);

    return users.map(user => this.documentToUser(user));
  }

  async count(options: UserCountOptions): Promise<number> {
    const filter: Record<string, unknown> = { studioId: options.studioId };

    // Apply same filters as list
    if (options.role) {
      filter['role'] = options.role;
    }
    if (options.isActive !== undefined) {
      filter['isActive'] = options.isActive;
    }

    if (options.search) {
      filter['$or'] = [
        { name: { $regex: options.search, $options: 'i' } },
        { email: { $regex: options.search, $options: 'i' } }
      ];
    }

    return UserModel.countDocuments(filter);
  }

  async delete(id: string, studioId: string): Promise<boolean> {
    const result = await UserModel.findOneAndDelete({ _id: id, studioId });
    return result !== null;
  }

  private documentToUser(doc: UserDocument): User {
    return {
      id: doc._id.toString(),
      studioId: doc.studioId,
      email: doc.email,
      name: doc.name,
      role: doc.role,
      profilePictureUrl: doc.profilePictureUrl,
      isActive: doc.isActive,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt
    };
  }
}